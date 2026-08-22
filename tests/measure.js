// Mede a reducao dos compressores contra saida real.
//
// O README anunciava "~85%, ~90%, ~80%" com a ressalva de que nao tinha sido
// medido. Numero estimado num README e promessa: ninguem sabe se envelheceu, e
// no dia em que medimos tres dos filtros estavam quebrados contra a saida de
// verdade e ainda assim "reduziam" muito, porque jogar informacao fora tambem
// reduz. Reducao sozinha nao diz nada; o teste ao lado cobra o sinal.
//
// Uso: npm run measure

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const FIXTURES_DIR = path.join(__dirname, 'fixtures');
const PS_FILTER = path.join(__dirname, '..', 'bin', 'ps-filter.js');

// `baseline` e o que apareceria na janela sem o plugin: a saida do comando que
// a pessoa digitou. `input` e o que o filtro recebe, que difere so no brakeman,
// onde o ps-filter injeta `-f json`. Medir contra o JSON compararia com um
// texto que ninguem veria.
//
// `mustContain` e o que nao pode sumir na compressao. Sem isso a metrica premia
// o filtro que descarta tudo.
const FIXTURES = [
  {
    label: 'rubocop: 61 offenses em 553 arquivos',
    filter: 'rubocop',
    baseline: 'rubocop-prostaff-api.txt',
    exitCode: 1,
    minReduction: 0.90,
    mustContain: [
      /RUBOCOP: 61 offenses in 553 files/,
      /Style\/StringLiterals: 23x/,
      /Layout\/HashAlignment: 15x/,
    ],
  },
  {
    label: 'brakeman: 1 warning HIGH',
    filter: 'brakeman',
    baseline: 'brakeman-prostaff-api.txt',
    input: 'brakeman-prostaff-api.json',
    exitCode: 3,
    minReduction: 0.85,
    mustContain: [
      /BRAKEMAN: 1 warnings \(H:1 M:0 L:0\)/,
      /Gemfile\.lock:318/,
      /Unmaintained Dependency/,
    ],
  },
  {
    label: 'rspec: suite nao carrega, 203 erros',
    filter: 'rspec',
    baseline: 'rspec-suite-nao-carrega.txt',
    exitCode: 1,
    minReduction: 0.98,
    mustContain: [
      /falhou fora dos exemplos/,
      /PG::ConnectionBad/,
      /rails_helper\.rb:26/,
    ],
  },
  {
    label: 'rspec: 43 falhas em 3330 exemplos',
    filter: 'rspec',
    baseline: 'rspec-suite-real.txt',
    exitCode: 1,
    minReduction: 0.80,
    mustContain: [
      /FAILURES \(43\)/,
      /SUMMARY: 3330 examples, 43 failures, 3 pending/,
      /DiscordDmService/,
      /At: \.\/spec\//,
    ],
  },
  {
    label: 'rails db:migrate: 138 migrations',
    filter: 'rails-migrate',
    baseline: 'rails-migrate-138.txt',
    exitCode: 0,
    minReduction: 0.85,
    mustContain: [
      /RAILS DB:MIGRATE: 138 migrations, 0 erros/,
      /20241001000001 EnableUuidExtension \(0\.2883s\)/,
      /20260625152216 AddOpponentPicksToDraftPlans/,
    ],
  },
  {
    label: 'docker logs: postgres, 222 linhas',
    filter: 'docker-logs',
    baseline: 'docker-logs-postgres.txt',
    exitCode: 0,
    minReduction: 0.75,
    mustContain: [
      /ERRORS\/WARNINGS \(10\)/,
      /schema "auth" already exists/,
      /supabase_vault/,
    ],
  },
  {
    label: 'rspec: 4 falhas em 40 exemplos',
    filter: 'rspec',
    baseline: 'rspec-com-falhas.txt',
    exitCode: 1,
    minReduction: 0.35,
    mustContain: [
      /FAILURES \(4\)/,
      /contrato sem data de termino/,
      /expected: \{status: "enviado"\}/,
      /At: \.\/spec\/roster_spec\.rb:13/,
      /SUMMARY: 40 examples, 4 failures, 1 pending/,
    ],
  },
];

// Roda o ps-filter de verdade, nao so o `compress`: o banner de exit code e o
// hint de saida bruta tambem ocupam a janela, e sao parte do que o modelo le.
//
// O `#` no fim protege o comando da injecao do brakeman. O ps-filter acrescenta
// `-f json -q` ao fim da linha, que aqui viraria argumento do `exit`.
function measure(fixture) {
  const baseline = fs.readFileSync(path.join(FIXTURES_DIR, fixture.baseline), 'utf8');
  const input = path.join(FIXTURES_DIR, fixture.input || fixture.baseline);
  const command = `cat ${JSON.stringify(input)}; exit ${fixture.exitCode} #`;

  const r = spawnSync(process.execPath, [PS_FILTER, fixture.filter, '--', command], {
    encoding: 'utf8',
    timeout: 30_000,
  });

  const output = r.stdout || '';

  return {
    ...fixture,
    before: baseline.length,
    after: output.length,
    beforeLines: baseline.split('\n').length,
    afterLines: output.split('\n').length,
    reduction: 1 - output.length / baseline.length,
    output,
    missing: fixture.mustContain.filter(re => !re.test(output)),
  };
}

function main() {
  const results = FIXTURES.map(measure);
  const pct = n => `${(n * 100).toFixed(1)}%`;

  console.log('\nReducao medida contra saida real (caracteres da janela):\n');
  console.log('| cenario | antes | depois | reducao | sinal |');
  console.log('|---|---:|---:|---:|---|');

  for (const r of results) {
    const sinal = r.missing.length === 0 ? 'ok' : `PERDEU ${r.missing.length}`;
    console.log(`| ${r.label} | ${r.before} | ${r.after} | ${pct(r.reduction)} | ${sinal} |`);
  }

  const quebrados = results.filter(r => r.missing.length > 0);
  if (quebrados.length > 0) {
    console.log('\nSinal perdido na compressao:');
    for (const r of quebrados) {
      for (const re of r.missing) console.log(`  ${r.label}: ${re}`);
    }
    process.exit(1);
  }

  console.log('\nTodo sinal exigido sobreviveu.\n');
}

if (require.main === module) main();

module.exports = { FIXTURES, measure };
