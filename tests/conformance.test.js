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

// Um projeto de mentira cujo path contem prostaff-api, para o hook ativar.
function fakeProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prostaff-api-'));
  fs.writeFileSync(path.join(dir, 'Gemfile.lock'), 'GEM\n  specs:\n    rails (7.2.3.1)\n');
  return dir;
}

describe('UserPromptSubmit: campo do payload', () => {
  const cwd = fakeProject();

  test('responde ao campo `prompt`, que e o que o runtime manda', () => {
    const { stdout } = runHook('user-prompt-submit', {
      hook_event_name: 'UserPromptSubmit',
      session_id: 'conformance-prompt',
      cwd,
      prompt: '/ps:help',
    });
    assert.match(stdout, /ProStaff Hooks - comandos:/);
  });

  test('nao responde a `message`, que nunca existiu na API', () => {
    const { stdout } = runHook('user-prompt-submit', {
      hook_event_name: 'UserPromptSubmit',
      session_id: 'conformance-message',
      cwd,
      message: '/ps:help',
    });
    assert.strictEqual(stdout.trim(), '', 'ler `message` e o bug que desligou os comandos');
  });

  test('/ps:domain le e escreve o dominio da sessao', () => {
    const session = 'conformance-domain';
    const set = runHook('user-prompt-submit', {
      session_id: session, cwd, prompt: '/ps:domain auth',
    });
    assert.match(set.stdout, /AUTH/);

    const get = runHook('user-prompt-submit', {
      session_id: session, cwd, prompt: '/ps:domain',
    });
    assert.match(get.stdout, /Dominio ativo: AUTH/);
  });

  test('sessoes diferentes nao sobrescrevem o dominio uma da outra', () => {
    runHook('user-prompt-submit', { session_id: 'sess-a', cwd, prompt: '/ps:domain ai' });
    runHook('user-prompt-submit', { session_id: 'sess-b', cwd, prompt: '/ps:domain infra' });

    const a = runHook('user-prompt-submit', { session_id: 'sess-a', cwd, prompt: '/ps:domain' });
    assert.match(a.stdout, /AI/, 'estado global compartilhado entre sessoes e regressao');
  });
});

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

  test('o campo de texto do UserPromptSubmit ainda se chama `prompt`', t => {
    if (!bin) return t.skip('runtime `claude` nao encontrado nesta maquina');
    const hits = grepCount(bin, 'hook_event_name:"UserPromptSubmit",prompt:');
    assert.ok(hits > 0, 'o runtime mudou o nome do campo; o hook precisa acompanhar');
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
