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

const { shellArg } = require('../lib/shell');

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

// Copia o minimo para rodar o install.sh e os hooks, num diretorio com o nome
// pedido. Serve para exercitar caminho com caractere que tem significado em
// regex, e caminho com espaco.
function minimalInstall(dirName) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'psinst-'));
  const dest = path.join(base, dirName);

  fs.mkdirSync(path.join(dest, 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(dest, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(dest, 'lib'), { recursive: true });

  for (const rel of ['install.sh', 'statusline.sh', 'bin/ps-filter.js',
    'hooks/session-start.js', 'hooks/pre-tool-use.js',
    'lib/shell.js', 'lib/project.js']) {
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

  test('a reescrita sobrevive a espaco no caminho da instalacao', () => {
    // O caminho do ps-filter entra numa linha de shell. Sem aspas, um clone em
    // `/tmp/ps hooks` fazia o comando do usuario morrer com "Cannot find
    // module" em vez de rodar comprimido.
    const install = minimalInstall('ps hooks');
    const r = spawnSync(process.execPath, [path.join(install, 'hooks', 'pre-tool-use.js')], {
      input: JSON.stringify(payload),
      encoding: 'utf8',
      timeout: 10_000,
    });

    const { updatedInput } = JSON.parse(r.stdout).hookSpecificOutput;
    const prefixo = updatedInput.command.split(' -- ')[0];

    // node + script + tipo do filtro
    const vistos = spawnSync('sh', ['-c', `set -- ${prefixo}; echo $#`], { encoding: 'utf8' });
    assert.strictEqual(vistos.stdout.trim(), '3', `shell quebrou: ${prefixo}`);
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

  test('statusLine nosso quebrado por espaco e consertado ao reinstalar', () => {
    // Os hooks migram para a versao citada, mas a statusLine era so escrita
    // quando ainda nao existia: quem instalou num caminho com espaco ficava com
    // o badge morto para sempre, sem nada indicando o porque.
    const install = minimalInstall('ps hooks');
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    fs.writeFileSync(settingsPath, JSON.stringify({
      statusLine: { type: 'command', command: `${install}/statusline.sh` },
    }));

    execFileSync('bash', [path.join(install, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const { command } = JSON.parse(fs.readFileSync(settingsPath, 'utf8')).statusLine;
    const r = spawnSync('sh', ['-c', `set -- ${command}; echo $#`], { encoding: 'utf8' });
    assert.strictEqual(r.stdout.trim(), '1', `statusLine segue quebrada: ${command}`);
  });

  test('statusLine nossa apontando para script que sumiu e substituida', () => {
    // Mesmo caso do hook de UserPromptSubmit deletado, na outra chave: o
    // registro sobrevive ao arquivo e o runtime passa a falhar a cada render.
    //
    // Aqui a cura vem da reescrita, nao da poda: qualquer statusLine nossa vira
    // a atual. Este teste existe para travar isso, porque a diferenca entre
    // "curou" e "nunca esteve doente" nao aparece lendo o codigo.
    const install = minimalInstall('ps-hooks');
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    fs.writeFileSync(settingsPath, JSON.stringify({
      statusLine: { type: 'command', command: `${install}/statusline-antiga.sh` },
    }));

    execFileSync('bash', [path.join(install, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const { command } = JSON.parse(fs.readFileSync(settingsPath, 'utf8')).statusLine;
    assert.ok(!command.includes('statusline-antiga.sh'), 'registro morto sobreviveu');
    assert.ok(fs.existsSync(path.join(install, 'statusline.sh')));
    assert.match(command, /statusline\.sh$/);
  });

  test('statusLine de terceiro que aponta para script inexistente e mantida', () => {
    // A poda so mexe no que esta dentro do nosso diretorio. Script alheio pode
    // estar num caminho que so existe na maquina de quem configurou.
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    fs.writeFileSync(settingsPath, JSON.stringify({
      statusLine: { type: 'command', command: 'node /outro/projeto/statusline.js' },
    }));

    execFileSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    assert.strictEqual(
      JSON.parse(fs.readFileSync(settingsPath, 'utf8')).statusLine.command,
      'node /outro/projeto/statusline.js');
  });

  test('statusLine de terceiro nao e sobrescrita', () => {
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    const alheia = 'node /outro/projeto/statusline.js';
    fs.writeFileSync(settingsPath, JSON.stringify({
      statusLine: { type: 'command', command: alheia },
    }));

    execFileSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    assert.strictEqual(
      JSON.parse(fs.readFileSync(settingsPath, 'utf8')).statusLine.command, alheia);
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

  test('espaco no caminho da instalacao gera comando que o shell executa', () => {
    // Sem aspas, `node /tmp/ps hooks/hooks/session-start.js` vira dois
    // argumentos: o hook morre com "Cannot find module" e nada acusa.
    const install = minimalInstall('ps hooks');
    const project = fakeProject();

    execFileSync('bash', [path.join(install, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(
      fs.readFileSync(path.join(project, '.claude', 'settings.json'), 'utf8')
    );

    for (const section of ['SessionStart', 'PreToolUse']) {
      const { command } = settings.hooks[section][0].hooks[0];

      // O shell precisa enxergar um argumento so depois do `node`
      const r = spawnSync('sh', ['-c', `set -- ${command}; echo $#`], { encoding: 'utf8' });
      assert.strictEqual(r.stdout.trim(), '2', `${section}: ${command} vira mais de um argumento`);
    }
  });

  test('espaco no caminho: poda reconhece orfao ja citado', () => {
    const install = minimalInstall('ps hooks');
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    fs.writeFileSync(settingsPath, JSON.stringify({
      hooks: {
        UserPromptSubmit: [{
          hooks: [{ type: 'command', command: `node '${install}/hooks/user-prompt-submit.js'` }],
        }],
      },
    }));

    execFileSync('bash', [path.join(install, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.strictEqual(settings.hooks.UserPromptSubmit, undefined,
      'extracao que para no espaco nao enxerga o caminho citado');
  });

  test('instalacao antiga sem aspas nao vira hook duplicado', () => {
    // O caso real da migracao: num caminho com espaco a string gravada muda,
    // porque agora sai citada. Deduplicar pela string deixaria a entrada velha
    // e quebrada ao lado da nova, e o evento passaria a ter dois hooks.
    //
    // Com caminho comum a string nao muda, entao este teste so prova alguma
    // coisa no caminho com espaco.
    const install = minimalInstall('ps hooks');
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    fs.writeFileSync(settingsPath, JSON.stringify({
      hooks: {
        SessionStart: [{
          hooks: [{ type: 'command', command: `node ${install}/hooks/session-start.js` }],
        }],
      },
    }));

    execFileSync('bash', [path.join(install, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    const hooks = settings.hooks.SessionStart.flatMap(e => e.hooks);

    assert.strictEqual(hooks.length, 1, 'o mesmo script registrado duas vezes roda duas vezes');
    assert.strictEqual(
      spawnSync('sh', ['-c', `set -- ${hooks[0].command}; echo $#`], { encoding: 'utf8' })
        .stdout.trim(),
      '2',
      'a entrada que sobrou precisa ser a citada, nao a quebrada'
    );
  });

  test('aspa no caminho da instalacao: reinstalar atualiza, nao duplica', () => {
    // A aspa e o unico caractere que o quoting precisa escapar, entao o caminho
    // gravado deixa de conter o diretorio como substring literal. Reinstalar
    // passava a nao reconhecer o proprio comando: o hook virava dois.
    const install = minimalInstall("ps'hooks");
    const project = fakeProject();

    for (let i = 0; i < 2; i++) {
      execFileSync('bash', [path.join(install, 'install.sh'), project], {
        encoding: 'utf8', timeout: 30_000,
      });
    }

    const settings = JSON.parse(
      fs.readFileSync(path.join(project, '.claude', 'settings.json'), 'utf8')
    );

    for (const section of ['SessionStart', 'PreToolUse']) {
      const hooks = settings.hooks[section].flatMap(e => e.hooks);
      assert.strictEqual(hooks.length, 1, `${section}: reinstalar registrou o script duas vezes`);

      const r = spawnSync('sh', ['-c', `set -- ${hooks[0].command}; echo $#`], { encoding: 'utf8' });
      assert.strictEqual(r.stdout.trim(), '2', `${section}: ${hooks[0].command}`);
    }
  });

  test('aspa no caminho da instalacao: poda enxerga o orfao', () => {
    const install = minimalInstall("ps'hooks");
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    const orfao = `${install}/hooks/user-prompt-submit.js`;
    fs.writeFileSync(settingsPath, JSON.stringify({
      hooks: {
        UserPromptSubmit: [{
          hooks: [{ type: 'command', command: `node ${shellArg(orfao)}` }],
        }],
      },
    }));

    execFileSync('bash', [path.join(install, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.strictEqual(settings.hooks.UserPromptSubmit, undefined,
      'orfao escapado ficou invisivel para a poda');
  });

  test('atualizar o comando nao remove hook alheio da mesma entrada', () => {
    const project = fakeProject();
    const settingsPath = path.join(project, '.claude', 'settings.json');
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });

    fs.writeFileSync(settingsPath, JSON.stringify({
      hooks: {
        SessionStart: [{
          hooks: [
            { type: 'command', command: `node ${ROOT}/hooks/session-start.js` },
            { type: 'command', command: 'node /outro/projeto/hook.js' },
          ],
        }],
      },
    }));

    execFileSync('bash', [path.join(ROOT, 'install.sh'), project], {
      encoding: 'utf8', timeout: 30_000,
    });

    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    const comandos = settings.hooks.SessionStart.flatMap(e => e.hooks).map(h => h.command);

    assert.strictEqual(comandos.length, 2, 'trocar a entrada inteira leva o hook alheio junto');
    assert.ok(comandos.some(c => c.includes('/outro/projeto/hook.js')));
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
