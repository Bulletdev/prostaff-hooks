#!/usr/bin/env node
// UserPromptSubmit hook: handles /ps: slash commands
//
// Contrato do runtime (verificado contra claude 2.1.238): o texto digitado vem
// em `prompt`. Este hook lia `payload.message`, que nunca existiu - sempre
// undefined, nunca casava com /ps, e os cinco comandos nunca responderam.

const path = require('path');
const { isProstaffProject } = require('../lib/project');
const store = require('../lib/domain-store');

const VALID_DOMAINS = ['ai', 'auth', 'analytics', 'scouting', 'matches', 'players', 'messaging', 'infra', 'testing', 'general'];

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

  const cwd = payload.cwd || process.cwd();
  if (!isProstaffProject(cwd)) process.exit(0);

  const message = (payload.prompt || '').trim();
  if (!message.startsWith('/ps')) process.exit(0);

  const out = respond(message, payload.session_id);
  if (out) process.stdout.write(out);
  process.exit(0);
}

const COMMANDS = [
  [/^\/ps:help$/,             () => help()],
  [/^\/ps:domain$/,           (_m, sessionId) => showDomain(sessionId)],
  [/^\/ps:domain\s+(\S+)$/,   (m, sessionId) => setDomain(m[1].toLowerCase(), sessionId)],
  [/^\/ps:check$/,            () => checkInstructions()],
  [/^\/ps:full$/,             () => 'Compression desabilitada. Para persistir: adicione PS_HOOKS_DISABLED=1 ao ambiente.'],
];

function respond(message, sessionId) {
  for (const [pattern, handler] of COMMANDS) {
    const match = message.match(pattern);
    if (match) return handler(match, sessionId);
  }
  return null;
}

function help() {
  return [
    'ProStaff Hooks - comandos:',
    '  /ps:domain          - mostra dominio ativo',
    '  /ps:domain <nome>   - forca dominio manualmente',
    '  /ps:check           - instrucoes para checks comprimidos',
    '  /ps:full            - desabilita compression esta sessao',
    '  /ps:help            - este menu',
    '',
    `Dominios validos: ${VALID_DOMAINS.join(', ')}`,
  ].join('\n');
}

function showDomain(sessionId) {
  const domain = store.read(sessionId);
  return domain
    ? `Dominio ativo: ${domain.toUpperCase()}`
    : 'Dominio ainda nao detectado nesta sessao. Use /ps:domain <nome> para definir.';
}

function setDomain(requested, sessionId) {
  if (!VALID_DOMAINS.includes(requested)) {
    return `Dominio invalido. Validos: ${VALID_DOMAINS.join(', ')}`;
  }
  return store.write(sessionId, requested)
    ? `Dominio alterado para: ${requested.toUpperCase()}`
    : 'Erro ao salvar dominio.';
}

function checkInstructions() {
  const psFilter = path.join(__dirname, '..', 'bin', 'ps-filter.js');
  return [
    'Para rodar checks comprimidos:',
    `  node ${psFilter} brakeman -- brakeman -f json`,
    `  node ${psFilter} rubocop -- bundle exec rubocop --format json`,
    '',
    'Ou simplesmente execute os comandos normais - os hooks vao comprimir automaticamente.',
  ].join('\n');
}

module.exports = { respond, VALID_DOMAINS };
