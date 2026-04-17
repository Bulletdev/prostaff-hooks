// RSpec output compressor
// Keeps: failures (description + error + location), pending count, summary
// Drops: run options, progress dots, seed, deprecation boilerplate

function compress(output) {
  const lines = output.split('\n');

  const hasFailed = output.includes('Failures:') || / [1-9]\d* failures?/.test(output);

  if (!hasFailed) {
    const summary = findSummaryLine(lines);
    return summary ? `OK: ${summary}` : 'All tests passed.';
  }

  const failures = extractFailures(output);
  const summary = findSummaryLine(lines);
  const pending = extractPendingCount(output);

  const parts = [];

  if (failures.length > 0) {
    parts.push(`FAILURES (${failures.length}):\n`);
    failures.forEach((f, i) => {
      parts.push(`${i + 1}) ${f.description}`);
      if (f.error) parts.push(`   Error: ${f.error}`);
      if (f.location) parts.push(`   At: ${f.location}`);
      parts.push('');
    });
  }

  if (pending) parts.push(`PENDING: ${pending}`);
  if (summary) parts.push(`SUMMARY: ${summary}`);

  return parts.join('\n');
}

function findSummaryLine(lines) {
  return (
    lines
      .map(l => l.trim())
      .find(l => /^\d+ examples?/.test(l)) || null
  );
}

function extractPendingCount(output) {
  const m = output.match(/(\d+) pending/);
  return m ? m[1] : null;
}

function extractFailures(output) {
  const failures = [];

  // Split on failure headers: "  1) Description"
  const failureSection = output.split(/^Failures:\s*$/m)[1] || '';
  const rawBlocks = failureSection.split(/^\s{1,4}\d+\)/m).filter(Boolean);

  for (const block of rawBlocks) {
    const blockLines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (blockLines.length === 0) continue;

    const failure = {
      description: blockLines[0] || '(unknown)',
      error: null,
      location: null,
    };

    for (const line of blockLines.slice(1)) {
      if (!failure.error) {
        if (/^(Failure\/Error:|expected|got|ArgumentError|NoMethodError|RuntimeError|ActiveRecord::|NameError:|TypeError:)/.test(line)) {
          failure.error = line.replace(/^Failure\/Error:\s*/, '');
          continue;
        }
      }
      if (!failure.location && /^#\s+\.\/spec\//.test(line)) {
        failure.location = line.replace(/^#\s+/, '');
        break;
      }
    }

    failures.push(failure);
  }

  return failures;
}

module.exports = { compress };
