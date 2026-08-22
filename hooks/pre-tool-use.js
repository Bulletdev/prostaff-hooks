#!/usr/bin/env node
// PreToolUse hook: intercepts Bash tool calls and routes ProStaff commands through ps-filter
//
// Contrato do runtime (verificado contra claude 2.1.238):
//   entrada  -> { tool_name, tool_input, tool_use_id, cwd, transcript_path, ... }
//   saida    -> { hookSpecificOutput: { hookEventName, updatedInput } }
// Um `tool_input` na raiz do stdout, que era o que este hook devolvia, e
// ignorado em silencio: nenhum comando era reescrito e o compressor nunca rodou.

const path = require('path');
const { isProstaffProject } = require('../lib/project');
const { shellArg } = require('../lib/shell');

const ROOT = path.join(__dirname, '..');

// A reescrita vira linha de shell, entao o caminho precisa de aspas quando tem
// espaco: um clone em `/tmp/ps hooks` produzia `node /tmp/ps hooks/bin/...`, o
// shell lia dois argumentos e o comando do usuario morria com "Cannot find
// module" em vez de rodar.
const PS_FILTER = shellArg(path.join(ROOT, 'bin', 'ps-filter.js'));

if (require.main === module) main();

function main() {
  let input = '';
  process.stdin.on('data', chunk => (input += chunk));
  process.stdin.on('end', () => handle(input));
}

function handle(input) {
  let payload;
  try {
    payload = JSON.parse(input);
  } catch {
    process.exit(0);
  }

  const command = (payload.tool_input?.command || '').trim();
  if (!applies(payload, command)) process.exit(0);

  const rewrite = getRewrite(command);
  if (!rewrite) process.exit(0);

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        updatedInput: {
          ...payload.tool_input,
          command: rewrite,
        },
      },
    })
  );
  process.exit(0);
}

// O hook so age em comando Bash, dentro do projeto alvo e com compressao ligada
function applies(payload, command) {
  if (payload.tool_name !== 'Bash') return false;
  if (!command) return false;
  if (process.env.PS_HOOKS_DISABLED === '1') return false;

  return isProstaffProject(payload.cwd) ||
    isProstaffProject(payload.transcript_path) ||
    isProstaffProject(process.cwd());
}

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

  // Ja passou pelo filtro: reescrever de novo aninharia ps-filter em ps-filter
  if (c.includes('ps-filter.js')) return null;

  // Direct match
  const type = getFilterType(c);
  if (type) return `node ${PS_FILTER} ${type} -- ${c}`;

  // Unwrap: docker exec [-flags] <container> <inner-command>
  const inner = unwrapDockerExec(c);
  if (inner) {
    const innerType = getFilterType(inner);
    if (innerType) return `node ${PS_FILTER} ${innerType} -- ${c}`;
  }

  return null;
}

// Covers: docker exec prostaff-api-api-1 bundle exec rspec
//         docker exec -it prostaff-api-api-1 bundle exec rubocop
//
// Feito por tokens em vez de regex: o padrao anterior aninhava quantificador
// (`(?:-[^\s]+\s+)*` seguido de `\S+`), que e ambiguo e backtrack em excesso.
function unwrapDockerExec(command) {
  const parts = command.split(/\s+/);
  if (parts[0] !== 'docker' || parts[1] !== 'exec') return null;

  let i = 2;
  while (i < parts.length && parts[i].startsWith('-')) i++;   // flags
  i++;                                                        // container

  return parts.slice(i).join(' ') || null;
}

module.exports = { getRewrite, getFilterType };
