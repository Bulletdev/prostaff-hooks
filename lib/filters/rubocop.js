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

function parseTextOffenses(lines) {
  const offenses = [];

  for (const line of lines) {
    // app/controllers/foo.rb:85:7: C: CopName: message
    const m = line.match(/^(.+\.rb):(\d+):\d+:\s+([CWEF]):\s+([\w/]+):\s+(.+)$/);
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
