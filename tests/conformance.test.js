// Suite de conformidade com a API do runtime.
//
// Os tres mecanismos deste plugin ficaram desligados por meses porque nada
// comparava o que o codigo usa com o que o runtime expoe: o hook lia
// `payload.message` (o runtime manda `prompt`), o PreToolUse devolvia
// `tool_input` na raiz (o runtime le `hookSpecificOutput.updatedInput`), e o
// installer instruia `statusCommand` (a chave e `statusLine`). Nenhum dos tres
// emitia erro. Estes testes existem para que a proxima vez emita.

const { test, describe } = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const HOOK = name => path.join(ROOT, 'hooks', `${name}.js`);

// Eventos de hook que o runtime realmente publica. Qualquer nome fora desta
// lista no install.sh e hook morto.
const RUNTIME_HOOK_EVENTS = new Set([
  'PreToolUse', 'PostToolUse', 'UserPromptSubmit', 'SessionStart', 'SessionEnd',
  'Stop', 'SubagentStop', 'PreCompact', 'Notification',
]);

function runHook(name, payload, env = {}) {
  const r = spawnSync(process.execPath, [HOOK(name)], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 10_000,
  });
  return { stdout: r.stdout || '', stderr: r.stderr || '', status: r.status };
}

// Copia so o que o install.sh precisa, num diretorio com o nome pedido. Serve
// para exercitar caminho com caractere que tem significado em regex.
function minimalInstall(dirName) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'psinst-'));
  const dest = path.join(base, dirName);

  fs.mkdirSync(path.join(dest, 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(dest, 'bin'), { recursive: true });

  for (const rel of ['install.sh', 'statusline.sh', 'bin/ps-filter.js',
    'hooks/session-start.js', 'hooks/pre-tool-use.js']) {
    fs.copyFileSync(path.join(ROOT, rel), path.join(dest, rel));
  }

  return dest;
}

// Um projeto de mentira cujo path contem prostaff-api, para o hook ativar.
function fakeProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prostaff-api-'));
  fs.writeFileSync(path.join(dir, 'Gemfile.lock'), 'GEM\n  specs:\n    rails (7.2.3.1)\n');
  return dir;
}

describe('PreToolUse: formato da reescrita', () => {
  const cwd = fakeProject();

  const payload = {
    hook_event_name: 'PreToolUse',
    session_id: 'conformance-pretool',
    cwd,
    tool_name: 'Bash',
    tool_input: { command: 'bundle exec rspec spec/models', description: 'roda specs' },
    tool_use_id: 'toolu_test',
  };

  test('devolve hookSpecificOutput.updatedInput, nao tool_input na raiz', () => {
    const { stdout } = runHook('pre-tool-use', payload);
    const out = JSON.parse(stdout);

    assert.ok(out.hookSpecificOutput, 'sem hookSpecificOutput o runtime ignora a saida');
    assert.strictEqual(out.hookSpecificOutput.hookEventName, 'PreToolUse');
    assert.ok(out.hookSpecificOutput.updatedInput, 'updatedInput e o campo que reescreve');
    assert.strictEqual(out.tool_input, undefined, 'tool_input na raiz e ignorado em silencio');
  });

  test('a reescrita passa pelo ps-filter e preserva os outros campos', () => {
    const { stdout } = runHook('pre-tool-use', payload);
    const { updatedInput } = JSON.parse(stdout).hookSpecificOutput;

    assert.match(updatedInput.command, /ps-filter\.js rspec -- bundle exec rspec spec\/models/);
    assert.strictEqual(updatedInput.description, 'roda specs');
  });

  test('nao reescreve comando que ja passou pelo filtro', () => {
    const { stdout } = runHook('pre-tool-use', {
      ...payload,
      tool_input: { command: 'node /x/bin/ps-filter.js rspec -- bundle exec rspec' },
    });
    assert.strictEqual(stdout.trim(), '', 'reescrever de novo aninharia ps-filter em ps-filter');
  });

  test('PS_HOOKS_DISABLED desliga a reescrita', () => {
    const { stdout } = runHook('pre-tool-use', payload, { PS_HOOKS_DISABLED: '1' });
    assert.strictEqual(stdout.trim(), '');
  });

  test('nao toca em tool que nao seja Bash', () => {
    const { stdout } = runHook('pre-tool-use', { ...payload, tool_name: 'Read' });
    assert.strictEqual(stdout.trim(), '');
  });
});

describe('install.sh: chaves de settings.json', () => {
  test('escreve statusLine (objeto), nunca statusCommand', () => {
    const project = fakeProject();
    execFileSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settingsPath = path.join(project, '.claude', 'settings.json');
    const raw = fs.readFileSync(settingsPath, 'utf8');
    const settings = JSON.parse(raw);

    assert.strictEqual(raw.includes('statusCommand'), false, 'chave inexistente no runtime');
    assert.strictEqual(settings.statusLine.type, 'command');
    assert.match(settings.statusLine.command, /statusline\.sh$/);
  });

  test('so registra evento de hook que o runtime publica', () => {
    const project = fakeProject();
    execFileSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(
      fs.readFileSync(path.join(project, '.claude', 'settings.json'), 'utf8')
    );

    for (const event of Object.keys(settings.hooks)) {
      assert.ok(RUNTIME_HOOK_EVENTS.has(event), `evento inexistente na API: ${event}`);
    }
  });

  test('e idempotente e nao duplica entrada', () => {
    const project = fakeProject();
    const run = () => execFileSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });
    run();
    run();

    const settings = JSON.parse(
      fs.readFileSync(path.join(project, '.claude', 'settings.json'), 'utf8')
    );
    assert.strictEqual(settings.hooks.PreToolUse.length, 1);
  });

  test('remove registro nosso que aponta para script inexistente', () => {
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    // Estado real de quem instalou antes do hook de UserPromptSubmit sumir
    fs.writeFileSync(settingsPath, JSON.stringify({
      hooks: {
        UserPromptSubmit: [{
          hooks: [{ type: 'command', command: `node ${ROOT}/hooks/user-prompt-submit.js` }],
        }],
      },
    }));

    execFileSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.strictEqual(settings.hooks.UserPromptSubmit, undefined,
      'registro orfao falha com "Cannot find module" a cada prompt');
  });

  test('entrada com hook orfao e hook vivo mantem o vivo', () => {
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    fs.writeFileSync(settingsPath, JSON.stringify({
      hooks: {
        Stop: [{
          hooks: [
            { type: 'command', command: `node ${ROOT}/hooks/nao-existe.js` },
            { type: 'command', command: `node ${ROOT}/hooks/session-start.js` },
          ],
        }],
      },
    }));

    execFileSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    const comandos = settings.hooks.Stop[0].hooks.map(h => h.command);

    assert.strictEqual(comandos.length, 1, 'podar por entrada leva o hook vivo junto');
    assert.match(comandos[0], /session-start\.js/);
  });

  test('poda funciona com metachar de regex no caminho da instalacao', () => {
    // Um `+` no caminho do clone virava quantificador quando hooksDir era
    // interpolado num RegExp: a poda nao casava nada e nao avisava.
    const install = minimalInstall('ps+hooks');
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    fs.writeFileSync(settingsPath, JSON.stringify({
      hooks: {
        UserPromptSubmit: [{
          hooks: [{ type: 'command', command: `node ${install}/hooks/user-prompt-submit.js` }],
        }],
      },
    }));

    execFileSync('bash', [path.join(install, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.strictEqual(settings.hooks.UserPromptSubmit, undefined,
      'orfao sobreviveu porque o caminho foi tratado como padrao');
  });

  test('colchete no caminho da instalacao nao derruba o install', () => {
    const install = minimalInstall('ps[hooks');
    const project = fakeProject();

    const r = spawnSync('bash', [path.join(install, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    assert.strictEqual(r.status, 0, `install morreu: ${r.stderr}`);
  });

  test('nao remove hook de terceiro', () => {
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    const alheio = { hooks: [{ type: 'command', command: 'node /outro/projeto/hook.js' }] };
    fs.writeFileSync(settingsPath, JSON.stringify({ hooks: { Stop: [alheio] } }));

    execFileSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.deepStrictEqual(settings.hooks.Stop, [alheio], 'so podemos podar o que e nosso');
  });

  test('nao sobrescreve settings.json que nao consegue parsear', () => {
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(settingsPath, '{ isso nao e json');

    const r = spawnSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    assert.notStrictEqual(r.status, 0, 'deve falhar em vez de apagar configuracao alheia');
    assert.strictEqual(fs.readFileSync(settingsPath, 'utf8'), '{ isso nao e json');
  });
});

describe('conformidade contra o runtime instalado', () => {
  // R8.6b do PRD do harness: validar contra o binario em uso, nao contra a doc.
  const bin = resolveRuntimeBinary();

  test('o TUI ainda rejeita comando fora do registry', t => {
    if (!bin) return t.skip('runtime `claude` nao encontrado nesta maquina');
    // Enquanto isso valer, `/ps:algo` so pode existir como skill de plugin:
    // um hook de UserPromptSubmit nunca chega a ver o texto.
    assert.ok(grepCount(bin, 'Unknown command') > 0);
  });

  test('o runtime ainda aceita updatedInput no PreToolUse', t => {
    if (!bin) return t.skip('runtime `claude` nao encontrado nesta maquina');
    assert.ok(grepCount(bin, 'updatedInput') > 0);
    assert.ok(grepCount(bin, 'hookSpecificOutput') > 0);
  });
});

function resolveRuntimeBinary() {
  try {
    const which = execFileSync('sh', ['-c', 'command -v claude'], { encoding: 'utf8' }).trim();
    if (!which) return null;
    return fs.realpathSync(which);
  } catch {
    return null;
  }
}

function grepCount(file, pattern) {
  const r = spawnSync('grep', ['-a', '-c', '-F', pattern, file], { encoding: 'utf8' });
  return parseInt(r.stdout || '0', 10) || 0;
}
