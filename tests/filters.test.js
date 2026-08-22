// Caracterizacao dos compressores.
//
// O compressor decide o que o modelo ve de um comando. Se ele descartar a linha
// errada, o agente trabalha com informacao incompleta e nada acusa. Estes
// testes fixam o que precisa sobreviver a compressao.

const { test, describe } = require('node:test');
const assert = require('node:assert');

const brakeman = require('../lib/filters/brakeman');
const rubocop = require('../lib/filters/rubocop');
const bundlerAudit = require('../lib/filters/bundler_audit');
const rails = require('../lib/filters/rails');
const docker = require('../lib/filters/docker');

describe('brakeman', () => {
  const report = JSON.stringify({
    warnings: [
      {
        confidence: 'High', file: 'app/services/riot_api_service.rb', line: 42,
        warning_type: 'SSRF', message: 'Possible SSRF', code: 'Net::HTTP.get(uri)',
      },
      {
        confidence: 'Medium', file: 'app/controllers/players_controller.rb', line: 10,
        warning_type: 'Mass Assignment', message: 'Unprotected attributes',
      },
      { confidence: 'Weak', file: 'app/models/player.rb', line: 3, warning_type: 'SQL Injection', message: 'ok' },
    ],
    errors: [],
  });

  test('HIGH aparece sempre, com arquivo e linha', () => {
    const out = brakeman.compress(report);
    assert.match(out, /HIGH:/);
    assert.match(out, /riot_api_service\.rb:42/);
    assert.match(out, /SSRF/);
  });

  test('o cabecalho conta as tres confiancas', () => {
    const out = brakeman.compress(report);
    assert.match(out, /H:1 M:1 L:1/);
  });

  test('erro de scan nao e engolido', () => {
    const out = brakeman.compress(JSON.stringify({
      warnings: [], errors: [{ error: 'could not parse app/models/x.rb' }],
    }));
    assert.match(out, /SCAN ERRORS: 1/);
    assert.match(out, /could not parse/);
  });

  test('saida que nao e JSON cai para o modo texto sem estourar', () => {
    const out = brakeman.compress('Security Warnings: 2\nConfidence: High\nFile: app/x.rb');
    assert.match(out, /Security Warnings: 2/);
  });

  test('relatorio limpo diz que esta limpo', () => {
    const out = brakeman.compress(JSON.stringify({ warnings: [], errors: [] }));
    assert.match(out, /No HIGH or MEDIUM warnings/);
  });

  test('exit 3 e "achei warning", nao "falhei"', () => {
    // `--exit-on-warn` e o padrao do brakeman: um unico warning ja faz o
    // processo sair 3. Tratar isso como execucao quebrada descartava o
    // relatorio exatamente quando havia o que relatar, entao o filtro so
    // entregava resumo em projeto limpo, que e quando ele nao serve.
    const out = brakeman.compress(report, 'brakeman', { ok: false, code: 3 });

    assert.match(out, /riot_api_service\.rb:42/);
    assert.doesNotMatch(out, /nao foi verificado/);
  });

  test('exit 7 continua sendo falha de execucao', () => {
    // 7 e `--exit-on-error`: o scan nao cobriu o projeto, entao nenhum
    // veredito sobre o codigo vale.
    const out = brakeman.compress(report, 'brakeman', { ok: false, code: 7 });
    assert.match(out, /nao foi verificado/);
  });

  test('progresso grudado no JSON nao derruba o parse', () => {
    // O brakeman escreve o progresso no stderr e o ps-filter junta os dois. O
    // ps-filter passa `-q` para isso nao acontecer, mas comando escrito a mao
    // com `-f json` continua chegando assim. Sem o recorte, o JSON caia no modo
    // texto, que contra JSON devolve os primeiros 500 caracteres de `scan_info`.
    const sujo = `${report}\nLoading scanner...\nProcessing gems...\n`;
    const out = brakeman.compress(sujo);

    assert.match(out, /BRAKEMAN: 3 warnings/);
    assert.doesNotMatch(out, /scan_info/);
  });
});

describe('rubocop', () => {
  const report = JSON.stringify({
    summary: { offense_count: 4, inspected_file_count: 2 },
    files: [
      {
        path: 'app/controllers/players_controller.rb',
        offenses: [
          { cop_name: 'Metrics/AbcSize', severity: 'convention', message: 'too high', location: { line: 12 } },
          { cop_name: 'Metrics/AbcSize', severity: 'convention', message: 'too high', location: { line: 40 } },
          { cop_name: 'Layout/LineLength', severity: 'convention', message: 'long', location: { line: 7 } },
        ],
      },
      {
        path: 'app/models/player.rb',
        offenses: [
          { cop_name: 'Metrics/AbcSize', severity: 'convention', message: 'too high', location: { line: 3 } },
        ],
      },
    ],
  });

  test('agrupa por cop e ordena por contagem', () => {
    const out = rubocop.compress(report);
    const abc = out.indexOf('Metrics/AbcSize');
    const layout = out.indexOf('Layout/LineLength');
    assert.ok(abc > -1 && layout > -1);
    assert.ok(abc < layout, 'o cop mais frequente vem primeiro');
    assert.match(out, /Metrics\/AbcSize: 3x/);
  });

  test('mantem exemplos com arquivo e linha', () => {
    const out = rubocop.compress(report);
    assert.match(out, /players_controller\.rb:12/);
  });

  test('projeto limpo nao vira lista vazia', () => {
    const out = rubocop.compress(JSON.stringify({
      summary: { offense_count: 0, inspected_file_count: 9 }, files: [],
    }));
    assert.match(out, /clean/);
    assert.match(out, /9 files/);
  });

  test('formato texto tambem e agrupado', () => {
    const out = rubocop.compress([
      'app/models/player.rb:85:7: C: Metrics/AbcSize: Assignment Branch Condition too high',
      'app/models/team.rb:12:3: C: Metrics/AbcSize: Assignment Branch Condition too high',
      '2 files inspected, 2 offenses detected',
    ].join('\n'));
    assert.match(out, /Metrics\/AbcSize: 2x/);
  });

  test('o marcador [Correctable] nao esconde a offense', () => {
    // O rubocop imprime `[Correctable]` entre a severidade e o nome do cop para
    // toda offense que ele sabe consertar. O padrao antigo exigia o cop logo
    // depois da severidade, entao numa rodada real do prostaff-api nenhuma das
    // 61 offenses casava. Zero offense levava ao veredito de "limpo", que via
    // exit 1 e respondia "nao verificado" com a saida crua: o agrupamento por
    // cop, que e o filtro inteiro, nunca rodou em producao.
    const out = rubocop.compress([
      'scripts/cleanup.rb:71:20: C: [Correctable] Style/CollectionQuerying: Use any? instead.',
      'scripts/cleanup.rb:78:8: C: [Correctable] Style/StringLiterals: Prefer single-quoted strings.',
      '553 files inspected, 2 offenses detected, 2 offenses autocorrectable',
    ].join('\n'), 'rubocop', { ok: false, code: 1 });

    assert.match(out, /Style\/CollectionQuerying: 1x/);
    assert.match(out, /Style\/StringLiterals: 1x/);
    assert.doesNotMatch(out, /nao foi verificado/,
      'offense parseada nao pode cair no veredito de comando quebrado');
  });

  test('severidade fora de CWEF tambem e lida', () => {
    // `I` (info) e `R` (refactor) existem e cairiam no mesmo buraco silencioso.
    const out = rubocop.compress([
      'app/models/player.rb:3:1: R: Style/GuardClause: Use a guard clause.',
      'app/models/team.rb:9:1: I: Lint/Debugger: Remove debugger entry point.',
      '2 files inspected, 2 offenses detected',
    ].join('\n'));

    assert.match(out, /Style\/GuardClause: 1x/);
    assert.match(out, /Lint\/Debugger: 1x/);
  });
});

describe('bundler-audit', () => {
  const report = [
    'Name: rack',
    'Version: 2.2.3',
    'Advisory: CVE-2022-30122',
    'Criticality: High',
    'URL: https://github.com/advisories/GHSA-hxqx-xwvh-44m2',
    'Title: Denial of Service in Rack Multipart Parsing',
    'Solution: upgrade to >= 2.2.3.1',
    '',
    'Name: nokogiri',
    'Version: 1.13.0',
    'Advisory: CVE-2022-24836',
    'Criticality: Medium',
    'Title: Inefficient Regular Expression Complexity',
    '',
    'Vulnerabilities found!',
  ].join('\n');

  test('separa HIGH das demais e conta certo', () => {
    const out = bundlerAudit.compress(report);
    assert.match(out, /2 vulnerabilities \(CRITICAL\/HIGH: 1\)/);
    assert.match(out, /CRITICAL\/HIGH:/);
    assert.match(out, /rack 2\.2\.3 \[CVE-2022-30122\]/);
  });

  test('o titulo da vulnerabilidade HIGH sobrevive', () => {
    const out = bundlerAudit.compress(report);
    assert.match(out, /Denial of Service in Rack Multipart Parsing/);
  });

  test('as de menor criticidade aparecem na lista secundaria', () => {
    const out = bundlerAudit.compress(report);
    assert.match(out, /OTHER \(1\)/);
    assert.match(out, /nokogiri/);
  });

  test('ausencia de vulnerabilidade e dita explicitamente', () => {
    const out = bundlerAudit.compress('No vulnerabilities found');
    assert.match(out, /No vulnerabilities found/);
  });

  test('saida que nao parseia devolve o final bruto, nao vazio', () => {
    const out = bundlerAudit.compress('erro inesperado do bundler-audit\nstack trace aqui');
    assert.match(out, /stack trace aqui/);
  });
});

describe('rails db:migrate', () => {
  const output = [
    '== 20231025120000 AddIndexToPlayers: migrating ================================',
    '-- add_index(:players, :organization_id)',
    '   -> 0.0123s',
    '== 20231025120000 AddIndexToPlayers: migrated (0.0130s) =======================',
  ].join('\n');

  test('mantem nome da migration e tempo', () => {
    const out = rails.compress(output, 'rails-migrate');
    assert.match(out, /AddIndexToPlayers/);
    assert.match(out, /0\.0123s/);
  });

  test('erro de migration e marcado', () => {
    const out = rails.compress(
      'StandardError: An error has occurred, all later migrations canceled',
      'rails-migrate'
    );
    assert.match(out, /\[ERROR\]/);
  });

  test('modo desconhecido nao inventa formato', () => {
    const out = rails.compress('saida qualquer', 'outro-modo');
    assert.match(out, /saida qualquer/);
  });

  // Monta um run de N migrations no formato que o rails imprime
  const runDe = n => Array.from({ length: n }, (_, i) => {
    const id = `2024100100000${i}`;
    return [
      `== ${id} Migration${i}: migrating ================================`,
      `-- create_table(:tabela_${i})`,
      '   -> 0.0100s',
      `-- add_index(:tabela_${i}, :nome)`,
      '   -> 0.0050s',
      `== ${id} Migration${i}: migrated (0.0160s) =======================`,
    ].join('\n');
  }).join('\n\n');

  test('run pequeno mantem o DDL inteiro', () => {
    // Rodar uma ou duas migrations e o caso do dia a dia, e ali o DDL que
    // rodou e a resposta, nao ruido.
    const out = rails.compress(runDe(2), 'rails-migrate');

    assert.match(out, /create_table\(:tabela_0\)/);
    assert.match(out, /add_index\(:tabela_1, :nome\)/);
    assert.match(out, /RAILS DB:MIGRATE: 2 migrations, 0 erros/);
  });

  test('run grande colapsa o corpo, mas nao esconde nenhuma migration', () => {
    // Num banco zerado o prostaff-api roda 138 migrations e imprime 103 KB.
    // Guardando todo `--` e todo `-> 0.0075s` a compressao dava 5,8%: o filtro
    // era passthrough justamente onde a janela precisava dele.
    const out = rails.compress(runDe(20), 'rails-migrate');

    assert.match(out, /RAILS DB:MIGRATE: 20 migrations/);
    assert.doesNotMatch(out, /create_table/);
    assert.match(out, /2 linhas de DDL/);
    assert.strictEqual((out.match(/^\d+ Migration\d+ /gm) || []).length, 20,
      'colapsar o corpo nao pode sumir com a lista do que rodou');
  });

  test('a migration que nao terminou mantem o corpo mesmo em run grande', () => {
    // Sem a linha de "migrated" ela quebrou, e e exatamente a que se quer ver.
    const quebrada = [
      runDe(20),
      '== 20241002000000 MigrationQueQuebra: migrating ===============================',
      '-- add_column(:players, :kda, :decimal)',
      'StandardError: An error has occurred, all later migrations canceled',
    ].join('\n');

    const out = rails.compress(quebrada, 'rails-migrate');

    assert.match(out, /MigrationQueQuebra \(NAO CONCLUIU\)/);
    assert.match(out, /add_column\(:players, :kda, :decimal\)/);
    assert.match(out, /\[ERROR\] StandardError/);
  });

  test('DDL que contem a palavra error nao vira erro', () => {
    // Uma migration do prostaff-api cria um CHECK com
    // `type IN ('info', 'error', ...)`. A linha inteira virava "[ERROR]" so
    // por conter a palavra, e o cabecalho passava a contar erro que nao houve.
    const out = rails.compress([
      '== 20241001000001 AddCheck: migrating =========================================',
      `-- execute("ALTER TABLE notifications ADD CONSTRAINT c CHECK (type IN ('info', 'error'));")`,
      '   -> 0.0100s',
      '== 20241001000001 AddCheck: migrated (0.0110s) ================================',
    ].join('\n'), 'rails-migrate');

    assert.match(out, /0 erros/);
    assert.doesNotMatch(out, /\[ERROR\]/);
  });
});

describe('docker logs', () => {
  const logs = [
    'prostaff-api-1  | Puma starting in cluster mode...',
    'prostaff-api-1  | * Listening on http://0.0.0.0:3000',
    'prostaff-api-1  | Started GET "/health" for 172.18.0.1',
    'prostaff-api-1  | Started GET "/api/v1/players" for 172.18.0.1',
    'prostaff-api-1  | NoMethodError: undefined method `kda\' for nil',
    'prostaff-api-1  | Completed 500 Internal Server Error',
  ].join('\n');

  test('erro sobe para o topo, separado do log de rotina', () => {
    const out = docker.compress(logs);
    assert.match(out, /ERRORS\/WARNINGS/);
    assert.match(out, /NoMethodError/);
    assert.ok(out.indexOf('NoMethodError') < out.indexOf('RECENT LOGS'));
  });

  test('health check e boilerplate de boot somem', () => {
    const out = docker.compress(logs);
    assert.doesNotMatch(out, /\/health/);
    assert.doesNotMatch(out, /Puma starting/);
  });

  test('prefixo de container e removido', () => {
    const out = docker.compress(logs);
    assert.doesNotMatch(out, /prostaff-api-1\s+\|/);
  });

  test('a requisicao real de aplicacao continua visivel', () => {
    const out = docker.compress(logs);
    assert.match(out, /api\/v1\/players/);
  });
});
