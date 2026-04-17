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

  const transcriptPath = payload.transcript_path || '';
  const isProstaff =
    transcriptPath.includes('prostaff-api') ||
    process.cwd().includes('prostaff-api');

  if (!isProstaff) process.exit(0);
  if (process.env.PS_HOOKS_DISABLED === '1') process.exit(0);

  const rewrite = getRewrite(command);
  if (!rewrite) process.exit(0);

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

// Returns the ps-filter type for a command, or null if not covered
function getFilterType(command) {
  const c = command.trim();
  const checks = [
    // docker: most specific first
    [/^docker\s+compose\s+logs/,           'docker-compose-logs'],
    [/^docker\s+logs\b/,                   'docker-logs'],
    [/^docker\s+\S.*\slogs/,               'docker-logs'],       // docker container logs <name>
    // ruby/rails
    [/^(bundle exec )?rspec/,              'rspec'],
    [/^(bundle exec )?brakeman/,           'brakeman'],
    [/^(bundle exec )?rubocop/,            'rubocop'],
    [/^(bundle exec )?bundler-audit/,      'bundler-audit'],
    [/^(bundle exec )?rails db:migrate/,   'rails-migrate'],
  ];

  for (const [pattern, type] of checks) {
    if (pattern.test(c)) return type;
  }
  return null;
}

function getRewrite(command) {
  const c = command.trim();

  // Direct match
  const type = getFilterType(c);
  if (type) return `node ${PS_FILTER} ${type} -- ${c}`;

  // Unwrap: docker exec [-flags] <container> <inner-command>
  // Covers: docker exec prostaff-api-api-1 bundle exec rspec
  //         docker exec -it prostaff-api-api-1 bundle exec rubocop
  const dockerExecM = c.match(/^docker\s+exec\s+(?:-[^\s]+\s+)*\S+\s+(.+)$/);
  if (dockerExecM) {
    const inner = dockerExecM[1].trim();
    const innerType = getFilterType(inner);
    if (innerType) return `node ${PS_FILTER} ${innerType} -- ${c}`;
  }

  return null;
}
