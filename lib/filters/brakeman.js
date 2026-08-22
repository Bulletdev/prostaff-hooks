// Brakeman output compressor (expects -f json, injected by ps-filter.js)
// Keeps: HIGH confidence always, MEDIUM up to 5, scan summary
// Drops: scan metadata, ignored warnings, weak/info confidence

const { failed, unverified } = require('./outcome');

const MAX_SCAN_ERRORS = 3;
const MAX_MEDIUM = 5;
const CODE_SNIPPET_CHARS = 80;

// `--exit-on-warn` e o padrao do brakeman, entao qualquer projeto com um
// warning sai 3. Tratar isso como execucao quebrada descartava o relatorio
// exatamente quando havia o que relatar: o filtro so entregava o resumo em
// projeto limpo, que e quando ele nao serve para nada.
//
// Os outros codigos continuam sendo falha. 7 e `--exit-on-error`, e ai o scan
// nao cobriu o projeto: dizer "sem achados" seria mentira.
const WARNINGS_FOUND = 3;

function compress(output, _type, outcome) {
  const data = parseReport(output);
  if (data === null) return compressText(output);

  if (failed(outcome) && outcome.code !== WARNINGS_FOUND) {
    return unverified('Brakeman', output);
  }

  return render(data.warnings || [], data.errors || []);
}

// O relatorio pode chegar com ruido em volta: o ps-filter passa `-q`, mas
// comando gravado a mao com `-f json` continua trazendo o progresso do stderr
// junto. Recortar o objeto custa menos que perder o relatorio inteiro para o
// modo texto.
function parseReport(output) {
  try {
    return JSON.parse(output);
  } catch { /* tem ruido em volta, tenta recortar */ }

  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  try {
    return JSON.parse(output.slice(start, end + 1));
  } catch {
    return null;
  }
}

function render(warnings, errors) {
  const high   = warnings.filter(w => w.confidence === 'High');
  const medium = warnings.filter(w => w.confidence === 'Medium');
  const low    = warnings.filter(w => !['High', 'Medium'].includes(w.confidence));

  const lines = [
    `BRAKEMAN: ${warnings.length} warnings (H:${high.length} M:${medium.length} L:${low.length})`,
  ];

  if (errors.length > 0) {
    lines.push(`SCAN ERRORS: ${errors.length}`);
    errors.slice(0, MAX_SCAN_ERRORS).forEach(e => lines.push(`  [ERR] ${e.error}`));
  }

  // HIGH nunca e truncado: e o achado que bloqueia PR no criterio do projeto
  lines.push(...section('HIGH', high, Infinity, true));
  lines.push(...section('MEDIUM', medium, MAX_MEDIUM, false));

  if (high.length + medium.length === 0) {
    lines.push('No HIGH or MEDIUM warnings.');
  }

  return lines.join('\n');
}

function section(label, warnings, limit, withCode) {
  if (warnings.length === 0) return [];

  const lines = [`\n${label}:`];

  warnings.slice(0, limit).forEach(w => {
    lines.push(`  ${w.file}:${w.line} [${w.warning_type}] ${w.message}`);
    if (withCode && w.code) lines.push(`    code: ${String(w.code).slice(0, CODE_SNIPPET_CHARS)}`);
  });

  if (warnings.length > limit) {
    lines.push(`  ...${warnings.length - limit} more ${label.toLowerCase()}`);
  }

  return lines;
}

function compressText(output) {
  const lines = output.split('\n');
  const result = [];

  for (const line of lines) {
    const t = line.trim();
    if (/^Security Warnings:\s+\d+/.test(t)) result.unshift(t);
    if (/^(Confidence|Category|Message|File|Line):\s+/.test(t)) result.push(t);
  }

  return result.length > 0 ? result.join('\n') : output.slice(0, 500);
}

module.exports = { compress };
