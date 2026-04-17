// bundler-audit output compressor
// Keeps: vulnerabilities with Name + CVE + Criticality + Title, summary line
// Drops: update noise, advisory URLs, solution lines, blank lines

function compress(output) {
  if (/No vulnerabilities found/i.test(output)) {
    return 'bundler-audit: No vulnerabilities found.';
  }

  const lines = output.split('\n');
  const vulns = [];
  let current = {};

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;

    const nameM    = t.match(/^Name:\s+(.+)/);
    const versionM = t.match(/^Version:\s+(.+)/);
    const cveM     = t.match(/^Advisory:\s+(CVE-\S+|OSVDB-\S+|GH[AS]A-\S+)/i);
    const critM    = t.match(/^Criticality:\s+(.+)/);
    const titleM   = t.match(/^Title:\s+(.+)/);

    if (nameM) {
      if (current.name) vulns.push({ ...current });
      current = { name: nameM[1] };
    }
    if (versionM && current.name) current.version = versionM[1];
    if (cveM    && current.name) current.cve     = cveM[1];
    if (critM   && current.name) current.crit    = critM[1];
    if (titleM  && current.name) current.title   = titleM[1];
  }
  if (current.name) vulns.push(current);

  if (vulns.length === 0) {
    // No structured output parsed — return trimmed tail
    return lines.filter(l => l.trim()).slice(-10).join('\n');
  }

  const critical = vulns.filter(v => /high|critical/i.test(v.crit || ''));
  const other    = vulns.filter(v => !/high|critical/i.test(v.crit || ''));

  const out = [`BUNDLER-AUDIT: ${vulns.length} vulnerabilities (CRITICAL/HIGH: ${critical.length})\n`];

  if (critical.length > 0) {
    out.push('CRITICAL/HIGH:');
    critical.forEach(v => {
      out.push(`  ${v.name} ${v.version || ''} [${v.cve || 'n/a'}] ${v.crit || ''}`);
      if (v.title) out.push(`    ${v.title}`);
    });
  }

  if (other.length > 0) {
    out.push(`\nOTHER (${other.length}):`);
    other.slice(0, 5).forEach(v => {
      out.push(`  ${v.name} ${v.version || ''} [${v.cve || 'n/a'}]`);
    });
    if (other.length > 5) out.push(`  ...${other.length - 5} more`);
  }

  return out.join('\n');
}

module.exports = { compress };
