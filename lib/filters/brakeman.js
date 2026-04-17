// Brakeman output compressor (expects -f json, injected by ps-filter.js)
// Keeps: HIGH confidence always, MEDIUM up to 5, scan summary
// Drops: scan metadata, ignored warnings, weak/info confidence

function compress(output) {
  let data;
  try {
    data = JSON.parse(output);
  } catch {
    return compressText(output);
  }

  const warnings = data.warnings || [];
  const errors = data.errors || [];

  const high   = warnings.filter(w => w.confidence === 'High');
  const medium = warnings.filter(w => w.confidence === 'Medium');
  const low    = warnings.filter(w => !['High', 'Medium'].includes(w.confidence));

  const lines = [];
  lines.push(`BRAKEMAN: ${warnings.length} warnings (H:${high.length} M:${medium.length} L:${low.length})`);

  if (errors.length > 0) {
    lines.push(`SCAN ERRORS: ${errors.length}`);
    errors.slice(0, 3).forEach(e => lines.push(`  [ERR] ${e.error}`));
  }

  if (high.length > 0) {
    lines.push('\nHIGH:');
    high.forEach(w => {
      lines.push(`  ${w.file}:${w.line} [${w.warning_type}] ${w.message}`);
      if (w.code) lines.push(`    code: ${String(w.code).slice(0, 80)}`);
    });
  }

  if (medium.length > 0) {
    lines.push('\nMEDIUM:');
    medium.slice(0, 5).forEach(w => {
      lines.push(`  ${w.file}:${w.line} [${w.warning_type}] ${w.message}`);
    });
    if (medium.length > 5) lines.push(`  ...${medium.length - 5} more medium`);
  }

  if (high.length === 0 && medium.length === 0) {
    lines.push('No HIGH or MEDIUM warnings.');
  }

  return lines.join('\n');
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
