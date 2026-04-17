#!/usr/bin/env node
// ps-filter.js — Executa o comando original e comprime o output para Claude
// Usage: node ps-filter.js <filter-type> -- <command args...>

const { spawnSync } = require('child_process');
const path = require('path');

const args = process.argv.slice(2);
const dashDash = args.indexOf('--');

if (args.length < 2 || dashDash === -1) {
  process.stderr.write('Usage: ps-filter.js <filter-type> -- <command...>\n');
  process.exit(1);
}

const filterType = args[0];
const cmdArgs = args.slice(dashDash + 1);
let fullCommand = cmdArgs.join(' ');

// Brakeman: inject -f json if not already present (enables structured parsing)
if (filterType === 'brakeman' && !/(-f|--format)\s+json/.test(fullCommand)) {
  fullCommand += ' -f json';
}

const result = spawnSync('sh', ['-c', fullCommand], {
  encoding: 'utf8',
  stdio: ['inherit', 'pipe', 'pipe'],
  env: { ...process.env },
  timeout: 300_000,
});

const stdout = result.stdout || '';
const stderr = result.stderr || '';
// Merge stderr only if not already present in stdout
const combined = stderr && !stdout.includes(stderr.slice(0, 40))
  ? stdout + '\n' + stderr
  : stdout;

const filterMap = {
  rspec:                 '../lib/filters/rspec',
  brakeman:              '../lib/filters/brakeman',
  rubocop:               '../lib/filters/rubocop',
  'bundler-audit':       '../lib/filters/bundler_audit',
  'docker-logs':         '../lib/filters/docker',
  'docker-compose-logs': '../lib/filters/docker',
  'rails-migrate':       '../lib/filters/rails',
};

const filterModule = filterMap[filterType];

if (!filterModule) {
  process.stdout.write(combined);
  process.exit(result.status ?? 0);
}

let filtered;
try {
  const filter = require(path.join(__dirname, filterModule));
  filtered = filter.compress(combined, filterType);
} catch {
  // Filter error: fall back to raw output — never swallow results
  process.stdout.write(combined);
  process.exit(result.status ?? 0);
}

process.stdout.write(filtered);
process.exit(result.status ?? 0);
