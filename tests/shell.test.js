// Quoting de caminho que vira linha de comando.
//
// O installer e o PreToolUse montavam a chamada interpolando o caminho cru. Num
// clone dentro de `/tmp/ps hooks` isso produzia `node /tmp/ps hooks/...`, que o
// shell le como dois argumentos. O hook morria com "Cannot find module" e nada
// acusava, que e o mesmo modo de falha silenciosa que ja tinha deixado os tres
// mecanismos deste plugin desligados por meses.

const { test, describe } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');

const { shellArg, scriptIn } = require('../lib/shell');

// Conta quantos argumentos o shell enxerga de verdade. Asserir sobre a string
// citada testaria a nossa opiniao sobre quoting; isto testa o shell.
function argsSeenByShell(command) {
  const r = spawnSync('sh', ['-c', `set -- ${command}; echo $#`], { encoding: 'utf8' });
  return Number(r.stdout.trim());
}

describe('shellArg', () => {
  test('caminho comum sai sem aspas', () => {
    // Precisa sair identico ao que as instalacoes antigas ja tem no disco:
    // mudar a string transformaria reinstalar em duplicar o hook.
    assert.strictEqual(shellArg('/home/user/prostaff-hooks/hooks/session-start.js'),
      '/home/user/prostaff-hooks/hooks/session-start.js');
  });

  test('espaco vira um argumento so para o shell', () => {
    const arg = shellArg('/tmp/ps hooks/hooks/session-start.js');
    assert.strictEqual(argsSeenByShell(`node ${arg}`), 2);
  });

  test('aspa simples no caminho nao escapa do quoting', () => {
    const arg = shellArg("/tmp/ps'hooks/x.js");
    assert.strictEqual(argsSeenByShell(`node ${arg}`), 2);

    const r = spawnSync('sh', ['-c', `printf %s ${arg}`], { encoding: 'utf8' });
    assert.strictEqual(r.stdout, "/tmp/ps'hooks/x.js");
  });

  test('metachar nao e expandido pelo shell', () => {
    for (const p of ['/tmp/a$HOME/x.js', '/tmp/a`id`/x.js', '/tmp/a;id/x.js', '/tmp/a*/x.js']) {
      const r = spawnSync('sh', ['-c', `printf %s ${shellArg(p)}`], { encoding: 'utf8' });
      assert.strictEqual(r.stdout, p, `${p} foi interpretado`);
    }
  });

  test('string vazia vira argumento vazio, nao some', () => {
    assert.strictEqual(argsSeenByShell(`node ${shellArg('')}`), 2);
  });
});

describe('scriptIn', () => {
  test('enxerga caminho sem aspas', () => {
    assert.strictEqual(scriptIn('node /a/b/hook.js', '/a/b'), '/a/b/hook.js');
  });

  test('enxerga caminho com espaco, citado ou nao', () => {
    const dir = '/tmp/ps hooks';
    const esperado = `${dir}/h.js`;

    assert.strictEqual(scriptIn(`node '${esperado}'`, dir), esperado);
    assert.strictEqual(scriptIn(`node "${esperado}"`, dir), esperado);
    // O formato que a instalacao antiga gravou, sem delimitador nenhum
    assert.strictEqual(scriptIn(`node ${esperado}`, dir), esperado);
  });

  test('enxerga .sh tambem, que e o caso da statusline', () => {
    assert.strictEqual(scriptIn('/a/b/statusline.sh', '/a/b'), '/a/b/statusline.sh');
  });

  test('nao para no meio quando o diretorio tem .js no nome', () => {
    assert.strictEqual(scriptIn('node /a/foo.js.d/hook.js', '/a'), '/a/foo.js.d/hook.js');
  });

  test('nao reclama de comando de terceiro', () => {
    assert.strictEqual(scriptIn('node /outro/projeto/hook.js', '/a/b'), null);
    assert.strictEqual(scriptIn('echo ola', '/a/b'), null);
    assert.strictEqual(scriptIn('', '/a/b'), null);
    assert.strictEqual(scriptIn(undefined, '/a/b'), null);
  });

  test('dois comandos que so diferem no quoting apontam para o mesmo script', () => {
    // E o que impede reinstalar de virar hook duplicado.
    const dir = '/tmp/ps hooks';
    assert.strictEqual(
      scriptIn(`node ${dir}/h.js`, dir),
      scriptIn(`node '${dir}/h.js'`, dir)
    );
  });

  test('ignora argumento que vem depois do script', () => {
    assert.strictEqual(scriptIn('node /a/b/f.js rspec -- bundle exec rspec', '/a/b'), '/a/b/f.js');
  });

  test('aspa simples fora de aspas continua sendo caminho literal', () => {
    // `'\''` so e escape dentro de aspas simples. Uma instalacao antiga gravou
    // o caminho cru, entao desfazer o escape aqui inventaria um arquivo.
    const dir = "/tmp/a'\\''b";
    assert.strictEqual(scriptIn(`node ${dir}/h.js`, dir), `${dir}/h.js`);
  });
});

// As duas funcoes existem para concordar entre si: uma escreve o comando, a
// outra reconhece o comando escrito. Testar as duas isoladas deixava passar o
// caso em que elas discordavam do mesmo caminho - era o que acontecia com aspa
// no nome do diretorio, onde `shellArg` produzia uma string que `scriptIn` nao
// enxergava, e reinstalar duplicava o hook em vez de atualizar.
describe('shellArg -> scriptIn', () => {
  const dirs = [
    '/home/user/prostaff-hooks',
    '/tmp/ps hooks',
    "/tmp/ps'hooks",
    "/tmp/it's ok",
    '/tmp/ps+hooks',
    '/tmp/ps[hooks',
    '/tmp/a$HOME',
  ];

  for (const dir of dirs) {
    test(`reconhece o que escreveu para ${dir}`, () => {
      const script = `${dir}/hooks/session-start.js`;
      const command = `node ${shellArg(script)}`;

      assert.strictEqual(scriptIn(command, dir), script);

      // E o shell precisa concordar que aquilo e um argumento so
      assert.strictEqual(argsSeenByShell(command), 2, command);
    });

    test(`o formato antigo e o novo apontam para o mesmo script em ${dir}`, () => {
      // A migracao: no disco esta a versao crua, e o installer vai gravar a
      // citada. Se as duas nao colidirem, o evento fica com dois hooks.
      const script = `${dir}/hooks/session-start.js`;
      assert.strictEqual(
        scriptIn(`node ${script}`, dir),
        scriptIn(`node ${shellArg(script)}`, dir)
      );
    });
  }
});
