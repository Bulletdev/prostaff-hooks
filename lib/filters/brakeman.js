// Brakeman output compressor (expects -f json, injected by ps-filter.js)
// Keeps: HIGH confidence always, MEDIUM up to 5, scan summary
// Drops: scan metadata, ignored warnings, weak/info confidence

const { failed, unverified } = require('./outcome');

const MAX_SCAN_ERRORS = 3;
const MAX_MEDIUM = 5;
const CODE_SNIPPET_CHARS = 80;

function compress(output, _type, outcome) {
  const data = parseReport(output);
  if (data === null) return compressText(output);

  // Brakeman sai 0 mesmo com warning, entao codigo diferente de zero aqui e
  // falha de execucao: o relatorio nao cobriu o projeto e nao da para dizer
  // que esta limpo.
  if (failed(outcome)) return unverified('Brakeman', output);

  return render(data.warnings || [], data.errors || []);
}

function parseReport(output) {
  try {
    return JSON.parse(output);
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
