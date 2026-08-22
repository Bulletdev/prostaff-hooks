// bundler-audit output compressor
// Keeps: vulnerabilities with Name + CVE + Criticality + Title, summary line
// Drops: update noise, advisory URLs, solution lines, blank lines

const { failed, unverified } = require('./outcome');

const FALLBACK_TAIL = 10;
const OTHER_SHOWN = 5;
const SEVERE = /high|critical/i;

// Campo do relatorio -> chave da vulnerabilidade
const FIELDS = [
  ['name',    /^Name:\s+(.+)/],
  ['version', /^Version:\s+(.+)/],
  ['cve',     /^Advisory:\s+(CVE-\S+|OSVDB-\S+|GH[AS]A-\S+)/i],
  ['crit',    /^Criticality:\s+(.+)/],
  ['title',   /^Title:\s+(.+)/],
];

function compress(output, _type, outcome) {
  if (/No vulnerabilities found/i.test(output)) {
    // Sair diferente de zero e dizer que nao achou nada e contradicao: o scan
    // provavelmente nem completou (banco de advisories desatualizado, rede)
    if (failed(outcome)) return unverified('bundler-audit', output);
    return 'bundler-audit: No vulnerabilities found.';
  }

  const lines = output.split('\n');
  const vulns = parse(lines);

  if (vulns.length === 0) {
    // No structured output parsed - return trimmed tail
    return lines.filter(l => l.trim()).slice(-FALLBACK_TAIL).join('\n');
  }

  return format(vulns);
}

function parse(lines) {
  const vulns = [];
  let current = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed) current = absorb(trimmed, current, vulns);
  }

  if (current.name) vulns.push(current);
  return vulns;
}

// Aplica a linha na vulnerabilidade em construcao e devolve a corrente.
// `Name:` abre uma nova e fecha a anterior, empurrando para `vulns`.
function absorb(trimmed, current, vulns) {
  for (const [key, pattern] of FIELDS) {
    const match = trimmed.match(pattern);
    if (!match) continue;

    if (key === 'name') {
      if (current.name) vulns.push(current);
      return { name: match[1] };
    }
    if (current.name) current[key] = match[1];
  }

  return current;
}

function format(vulns) {
  const critical = vulns.filter(v => SEVERE.test(v.crit || ''));
  const other = vulns.filter(v => !SEVERE.test(v.crit || ''));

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
    other.slice(0, OTHER_SHOWN).forEach(v => {
      out.push(`  ${v.name} ${v.version || ''} [${v.cve || 'n/a'}]`);
    });
    if (other.length > OTHER_SHOWN) out.push(`  ...${other.length - OTHER_SHOWN} more`);
  }

  return out.join('\n');
}

module.exports = { compress };
