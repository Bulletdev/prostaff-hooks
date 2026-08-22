// Rails command output compressor
// db:migrate: migration names + timing + errors only

const FALLBACK_TAIL = 5;
const PLAIN_TEXT_LIMIT = 500;

// Ordem importa: o primeiro padrao que casa decide o formato da linha.
const MIGRATE_LINES = [
  // "== 20231025120000 AddIndexToPlayers: migrating ====="
  [/^==\s+\d+\s+\w+:/, t => t.replace(/=+\s*/g, '').trim()],
  // "-- add_index(:players, :organization_id)" — o DDL que de fato rodou
  [/^--\s+\w+/, t => `  ${t}`],
  // "-> 0.0123s" — o tempo por operacao nao tem parenteses, e por isso era
  // descartado: o padrao antigo so aceitava "(0.0123s)"
  [/^->\s*[\d.]+s/, t => `  ${t}`],
  [/\([\d.]+s\)/, t => `  ${t}`],
  [/error|failed|exception/i, t => `[ERROR] ${t}`],
  [/up to date|no migrations to run|migrated/i, t => t],
];

function compress(output, mode) {
  if (mode === 'rails-migrate') return compressMigrate(output);
  return output.slice(0, PLAIN_TEXT_LIMIT);
}

function compressMigrate(output) {
  const lines = output.split('\n');
  const result = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const rule = MIGRATE_LINES.find(([pattern]) => pattern.test(trimmed));
    if (rule) result.push(rule[1](trimmed));
  }

  if (result.length === 0) {
    return lines.filter(l => l.trim()).slice(-FALLBACK_TAIL).join('\n');
  }

  return result.join('\n');
}

module.exports = { compress };
