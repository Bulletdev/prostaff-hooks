// RuboCop output compressor
// Groups offenses by cop name, top 10 by count with 2 examples each
// Drops: progress dots, auto-correctable markers, code snippets, line decorators

const { failed, unverified } = require('./outcome');

const TOP_COPS = 10;
const EXAMPLES_PER_COP = 2;

function compress(output, _type, outcome) {
  // Try JSON format first (--format json)
  const trimmed = output.trimStart();

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return compressJson(JSON.parse(output), outcome, output);
    } catch { /* fallthrough */ }
  }

  return compressText(output.split('\n'), outcome, output);
}

function compressJson(data, outcome, raw) {
  const offenses = [];

  for (const file of (data.files || [])) {
    for (const offense of (file.offenses || [])) {
      offenses.push({
        cop:      offense.cop_name,
        severity: offense.severity,
        message:  offense.message,
        file:     file.path,
        line:     offense.location?.line,
      });
    }
  }

  const summary = data.summary || {};
  return formatOffenses(offenses, {
    total: summary.offense_count,
    fileCount: summary.inspected_file_count,
    outcome,
    raw,
  });
}

function compressText(lines, outcome, raw) {
  const summaryLine = lines.find(l => /\d+ files? inspected/.test(l));

  return formatOffenses(parseTextOffenses(lines), {
    total: capture(summaryLine, /(\d+) offenses?/),
    fileCount: capture(summaryLine, /(\d+) files?/),
    outcome,
    raw,
  });
}

// app/controllers/foo.rb:85:7: C: CopName: message
//
// As severidades vao de I a F, e nao so CWEF: `I` (info) e `R` (refactor)
// existem e cairiam no mesmo buraco silencioso das outras.
const OFFENSE = /^(.+\.rb):(\d+):\d+:\s+([IRCWEF]):\s+([\w/]+):\s+(.+)$/;

// O rubocop imprime `[Correctable]` entre a severidade e o nome do cop para
// toda offense que ele sabe consertar. O padrao acima exige o cop logo depois
// da severidade, entao numa rodada real do prostaff-api nenhuma das 61 offenses
// casava: com zero offense o filtro ia para o veredito de "limpo", via exit 1 e
// respondia "nao verificado" com a saida crua. O agrupamento por cop, que e o
// filtro inteiro, nunca chegou a rodar em producao.
//
// Tirar o marcador antes em vez de torna-lo opcional dentro do padrao: grupo
// opcional com quantificador dentro sobe a altura de estrela do padrao para 2,
// que e ReDoS em potencial e o lint barra, com razao.
const MARKER = /^(.+\.rb:\d+:\d+:\s+[IRCWEF]:)\s+\[[A-Za-z]+\]/;

function parseTextOffenses(lines) {
  const offenses = [];

  for (const raw of lines) {
    const m = raw.replace(MARKER, '$1').match(OFFENSE);
    if (!m) continue;

    offenses.push({
      file:     m[1].replace(/^.*\/(app\/)/, '$1'),
      line:     m[2],
      severity: m[3],
      cop:      m[4],
      message:  m[5],
    });
  }

  return offenses;
}

function capture(line, pattern) {
  return line?.match(pattern)?.[1];
}

function formatOffenses(offenses, { total, fileCount, outcome, raw }) {
  if (offenses.length === 0) {
    return cleanVerdict(total, fileCount, outcome, raw);
  }

  const byCop = groupByCop(offenses);
  const sorted = Object.entries(byCop)
    .sort(([, a], [, b]) => b.count - a.count)
    .slice(0, TOP_COPS);

  const lines = [
    `RUBOCOP: ${total || offenses.length} offenses in ${fileCount || '?'} files\n`,
    'TOP COPS:',
    ...sorted.map(([cop, info]) => copLine(cop, info)),
  ];

  const remaining = Object.keys(byCop).length - sorted.length;
  if (remaining > 0) lines.push(`  ...${remaining} more cops`);

  return lines.join('\n');
}

// Zero offense so significa projeto limpo se o comando tiver terminado bem.
// RuboCop sai 2 em erro de execucao e ainda imprime `offense_count: 0`, entao
// ler so o numero devolve "clean" para um comando que nao inspecionou nada.
function cleanVerdict(total, fileCount, outcome, raw) {
  if (failed(outcome)) return unverified('RuboCop', raw || '');
  return `RuboCop: clean. ${total || 0} offenses in ${fileCount || 0} files.`;
}

function copLine(cop, info) {
  const more = info.count > EXAMPLES_PER_COP ? ', ...' : '';
  return `  [${info.severity}] ${cop}: ${info.count}x  (${info.examples.join(', ')}${more})`;
}

function groupByCop(offenses) {
  const byCop = {};

  for (const offense of offenses) {
    const entry = byCop[offense.cop] ||
      (byCop[offense.cop] = { count: 0, severity: offense.severity, examples: [] });

    entry.count++;
    if (entry.examples.length < EXAMPLES_PER_COP) {
      entry.examples.push(`${offense.file}:${offense.line}`);
    }
  }

  return byCop;
}

module.exports = { compress };
