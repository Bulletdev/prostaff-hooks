// Rails command output compressor
// db:migrate: migration names + timing + errors only

function compress(output, mode) {
  if (mode === 'rails-migrate') return compressMigrate(output);
  return output.slice(0, 500);
}

function compressMigrate(output) {
  const lines = output.split('\n');
  const result = [];

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;

    // Migration header: "== 20231025120000 AddIndexToPlayers: migrating ======"
    if (/^==\s+\d+\s+\w+:/.test(t)) {
      result.push(t.replace(/=+\s*/g, '').trim());
      continue;
    }

    // Migration timing: "-- add_index ... (0.1234s)"
    if (/\([\d.]+s\)/.test(t)) {
      result.push(`  ${t}`);
      continue;
    }

    // Errors
    if (/error|failed|exception/i.test(t)) {
      result.push(`[ERROR] ${t}`);
      continue;
    }

    // Terminal messages
    if (/up to date|no migrations to run|migrated/i.test(t)) {
      result.push(t);
    }
  }

  if (result.length === 0) {
    return lines.filter(l => l.trim()).slice(-5).join('\n');
  }

  return result.join('\n');
}

module.exports = { compress };
