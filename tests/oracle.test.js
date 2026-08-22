// Quem decide se o comando passou e o exit code.
//
// Antes: `process.exit(result.status ?? 0)` transformava morte por sinal em
// sucesso, e o filtro do rspec decidia por texto - uma suite que morria em
// LoadError chegava ao modelo como "OK: 0 examples, 0 failures".

const { test, describe } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const PS_FILTER = path.join(__dirname, '..', 'bin', 'ps-filter.js');
const { compress } = require('../lib/filters/rspec');

function runFilter(type, command, timeout = 30_000) {
  const r = spawnSync(process.execPath, [PS_FILTER, type, '--', command], {
    encoding: 'utf8',
    timeout,
  });
  return { stdout: r.stdout || '', status: r.status };
}

describe('ps-filter: propagacao de exit code', () => {
  test('exit 7 chega no chamador como 7', () => {
    const { status } = runFilter('rspec', 'exit 7');
    assert.strictEqual(status, 7);
  });

  test('exit 0 continua 0', () => {
    const { status } = runFilter('rspec', 'echo "3 examples, 0 failures"; exit 0');
    assert.strictEqual(status, 0);
  });

  test('processo morto por sinal nunca vira 0', () => {
    const { status, stdout } = runFilter('rspec', 'kill -TERM $$');
    assert.notStrictEqual(status, 0, 'SIGTERM virando sucesso e o bug de `status ?? 0`');
    assert.match(stdout, /KILLED|EXIT/);
  });

  test('comando com exit != 0 ganha banner com o codigo real', () => {
    const { stdout } = runFilter('rubocop', 'echo "1 file inspected, 0 offenses"; exit 1');
    assert.match(stdout, /EXIT 1/);
  });

  test('tipo de filtro desconhecido preserva saida e codigo', () => {
    const { stdout, status } = runFilter('nao-existe', 'echo alo; exit 3');
    assert.match(stdout, /alo/);
    assert.strictEqual(status, 3);
  });
});

describe('filtro rspec: veredito pelo exit code', () => {
  const LOAD_ERROR = [
    'An error occurred while loading ./spec/models/player_spec.rb.',
    'Failure/Error: require "nonexistent"',
    'LoadError: cannot load such file -- nonexistent',
    '0 examples, 0 failures, 1 error occurred outside of examples',
  ].join('\n');

  const GREEN = 'Finished in 2.1 seconds\n45 examples, 0 failures\n';

  const FAILING = [
    'Failures:',
    '',
    '  1) PlayersController GET #index returns 200',
    '     Failure/Error: expect(response).to have_http_status(:ok)',
    '       expected 200, got 500',
    '     # ./spec/controllers/players_controller_spec.rb:12',
    '',
    '45 examples, 1 failure',
  ].join('\n');

  test('LoadError com exit 1 nao vira OK', () => {
    const out = compress(LOAD_ERROR, 'rspec', { ok: false, code: 1 });
    assert.doesNotMatch(out, /^OK:/m, 'suite que nem carregou reportada como OK');
    assert.match(out, /falhou fora dos exemplos/);
    assert.match(out, /LoadError/, 'a causa real precisa sobreviver a compressao');
  });

  test('suite verde com exit 0 vira OK', () => {
    const out = compress(GREEN, 'rspec', { ok: true, code: 0 });
    assert.match(out, /^OK: 45 examples, 0 failures/);
  });

  test('falha de exemplo com exit 1 lista as falhas', () => {
    const out = compress(FAILING, 'rspec', { ok: false, code: 1 });
    assert.match(out, /FAILURES \(1\)/);
    assert.match(out, /expected 200, got 500/);
    assert.match(out, /players_controller_spec\.rb:12/);
  });

  test('exit 0 com texto de falha e reportado como inconsistencia', () => {
    const out = compress(FAILING, 'rspec', { ok: true, code: 0 });
    assert.match(out, /INCONSISTENTE/);
  });

  test('ponta a ponta: LoadError pelo ps-filter reprova e explica', () => {
    const script = `printf '%s\\n' ${JSON.stringify(LOAD_ERROR)}; exit 1`;
    const { stdout, status } = runFilter('rspec', script);
    assert.strictEqual(status, 1);
    assert.doesNotMatch(stdout, /^OK:/m);
    assert.match(stdout, /EXIT 1/);
  });
});

describe('contexto injetado nao carrega fato envelhecido', () => {
  const { buildContext } = require('../hooks/session-start');
  const fs = require('node:fs');
  const os = require('node:os');

  test('a versao do Rails vem do Gemfile.lock, nao do prompt', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prostaff-api-'));
    fs.writeFileSync(path.join(dir, 'Gemfile.lock'), 'GEM\n  specs:\n    rails (7.2.3.1)\n');

    const ctx = buildContext('general', dir);
    assert.match(ctx, /Rails 7\.2/);
    assert.doesNotMatch(ctx, /Rails 7\.1/, 'versao escrita a mao envelhece calada');
  });

  test('lockfile ausente declara que nao resolveu, em vez de chutar', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prostaff-api-'));
    fs.writeFileSync(path.join(dir, 'marker'), '');

    const ctx = buildContext('general', dir);
    assert.match(ctx, /versao nao resolvida/);
  });
});

describe('statusline cobre todos os dominios validos', () => {
  const fs = require('node:fs');
  const { VALID_DOMAINS } = require('../hooks/user-prompt-submit');

  test('nenhum dominio fica sem badge', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'statusline.sh'), 'utf8');
    for (const domain of VALID_DOMAINS) {
      assert.match(script, new RegExp(`^\\s*${domain}\\)`, 'm'), `sem case para ${domain}`);
    }
  });
});
