// Docker logs compressor
// Keeps: last 30 meaningful lines + all ERROR/WARN/exception lines
// Drops: health check requests, Puma startup boilerplate, blank lines

const KEEP_TAIL = 30;
const KEEP_IMPORTANT = 10;

// O Rails loga `Started GET "/health" for ...`, com aspas entre o verbo e o
// path. Sem o `"?` opcional nenhum health check era filtrado, que e justamente
// o ruido que este compressor existe para remover.
const NOISE = [
  /GET\s+"?\/health/i,
  /GET\s+"?\/up\b/i,
  /HEAD\s+"?\//i,
  /Puma\s+starting/i,
  /\* Listening on/i,
  /Use Ctrl-C to stop/i,
  /Booting Puma/i,
  /Rails\s+\d+\.\d+ application starting/i,
  /^\s*$/,
];

const IMPORTANT = [
  /error/i,
  /exception/i,
  /fatal/i,
  /\bWARN\b/,
  /failed/i,
  /undefined method/i,
  /NoMethodError/,
  /ActiveRecord::/,
  /Errno::/,
  /ActionController::RoutingError/,
];

function compress(output) {
  const raw = output.split('\n').filter(l => l.trim());

  // Strip docker log prefixes: "container | " or ISO timestamps
  const cleaned = raw.map(l =>
    l
      .replace(/^\S+\s+\|\s+/, '')
      .replace(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z\s+/, '')
      .trim()
  );

  const important = [...new Set(
    cleaned.filter(l => IMPORTANT.some(p => p.test(l)))
  )].slice(-KEEP_IMPORTANT);

  const routine = cleaned.filter(
    l => !NOISE.some(p => p.test(l)) && !IMPORTANT.some(p => p.test(l))
  );

  const tail = routine.slice(-KEEP_TAIL);
  const lines = [];

  if (important.length > 0) {
    lines.push(`ERRORS/WARNINGS (${important.length}):`);
    important.forEach(l => lines.push(`  ${l.slice(0, 150)}`));
    lines.push('');
  }

  lines.push(`RECENT LOGS (${tail.length}/${routine.length} lines):`);
  tail.forEach(l => lines.push(l.slice(0, 150)));

  const omitted = cleaned.length - tail.length - important.length;
  if (omitted > 0) lines.push(`\n[${omitted} lines omitted]`);

  return lines.join('\n');
}

module.exports = { compress };
