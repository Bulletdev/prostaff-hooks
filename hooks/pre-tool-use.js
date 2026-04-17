#!/usr/bin/env node
// PreToolUse hook: intercepts Bash tool calls and routes ProStaff commands through ps-filter

const path = require('path');

const ROOT = path.join(__dirname, '..');
const PS_FILTER = path.join(ROOT, 'bin', 'ps-filter.js');

let input = '';
process.stdin.on('data', chunk => (input += chunk));
process.stdin.on('end', () => {
  let payload;
  try {
    payload = JSON.parse(input);
  } catch {
    process.exit(0);
  }

  if (payload.tool_name !== 'Bash') process.exit(0);

  const command = (payload.tool_input?.command || '').trim();
  if (!command) process.exit(0);

  // Only activate for prostaff-api sessions
  const transcriptPath = payload.transcript_path || '';
  const isProstaff =
    transcriptPath.includes('prostaff-api') ||
    process.cwd().includes('prostaff-api');

  if (!isProstaff) process.exit(0);
  if (process.env.PS_HOOKS_DISABLED === '1') process.exit(0);

  const rewrite = getRewrite(command);
  if (!rewrite) process.exit(0);

  // Output modified tool_input — Claude Code uses this instead of the original
  process.stdout.write(
    JSON.stringify({
      tool_input: {
        ...payload.tool_input,
        command: rewrite,
      },
    })
  );
  process.exit(0);
});

function getRewrite(command) {
  // Most specific patterns first
  const patterns = [
    [/^docker\s+compose\s+logs/, `node ${PS_FILTER} docker-compose-logs -- ${command}`],
    [/^docker\s+\S.*\slogs/, `node ${PS_FILTER} docker-logs -- ${command}`],
    [/^(bundle exec )?rspec/, `node ${PS_FILTER} rspec -- ${command}`],
    [/^brakeman/, `node ${PS_FILTER} brakeman -- ${command}`],
    [/^(bundle exec )?rubocop/, `node ${PS_FILTER} rubocop -- ${command}`],
    [/^(bundle exec )?rails db:migrate/, `node ${PS_FILTER} rails-migrate -- ${command}`],
  ];

  for (const [pattern, rewritten] of patterns) {
    if (pattern.test(command)) return rewritten;
  }
  return null;
}
