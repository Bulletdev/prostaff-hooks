#!/usr/bin/env node
// UserPromptSubmit hook: handles /ps: slash commands

const fs = require('fs');
const path = require('path');

const FLAG_FILE = path.join(process.env.HOME || '', '.claude', '.ps-domain');
const VALID_DOMAINS = ['ai', 'auth', 'analytics', 'scouting', 'matches', 'players', 'messaging', 'infra', 'testing', 'general'];

let input = '';
process.stdin.on('data', chunk => (input += chunk));
process.stdin.on('end', () => {
  let payload;
  try {
    payload = JSON.parse(input);
  } catch {
    process.exit(0);
  }

  if (!process.cwd().includes('prostaff-api')) process.exit(0);

  const message = (payload.message || '').trim();
  if (!message.startsWith('/ps')) process.exit(0);

  handleCommand(message);
  process.exit(0);
});

function handleCommand(message) {
  if (message === '/ps:help') {
    process.stdout.write([
      'ProStaff Hooks - comandos:',
      '  /ps:domain          - mostra dominio ativo',
      '  /ps:domain <nome>   - forca dominio manualmente',
      '  /ps:check           - instrucoes para checks comprimidos',
      '  /ps:full            - desabilita compression esta sessao',
      '  /ps:help            - este menu',
      '',
      `Dominios validos: ${VALID_DOMAINS.join(', ')}`,
    ].join('\n'));
    return;
  }

  if (message === '/ps:domain') {
    let domain = 'general';
    try { domain = fs.readFileSync(FLAG_FILE, 'utf8', { size: 32 }).trim(); } catch { /* */ }
    process.stdout.write(`Dominio ativo: ${domain.toUpperCase()}`);
    return;
  }

  const domainMatch = message.match(/^\/ps:domain\s+(\S+)$/);
  if (domainMatch) {
    const requested = domainMatch[1].toLowerCase();
    if (!VALID_DOMAINS.includes(requested)) {
      process.stdout.write(`Dominio invalido. Validos: ${VALID_DOMAINS.join(', ')}`);
      return;
    }
    try {
      fs.writeFileSync(FLAG_FILE, requested, { mode: 0o600 });
      process.stdout.write(`Dominio alterado para: ${requested.toUpperCase()}`);
    } catch {
      process.stdout.write('Erro ao salvar dominio.');
    }
    return;
  }

  if (message === '/ps:check') {
    const psFilter = path.join(__dirname, '..', 'bin', 'ps-filter.js');
    process.stdout.write([
      'Para rodar checks comprimidos:',
      `  node ${psFilter} brakeman -- brakeman -f json`,
      `  node ${psFilter} rubocop -- bundle exec rubocop --format json`,
      '',
      'Ou simplesmente execute os comandos normais — os hooks vao comprimir automaticamente.',
    ].join('\n'));
    return;
  }

  if (message === '/ps:full') {
    process.stdout.write(
      'Compression desabilitada. Para persistir: adicione PS_HOOKS_DISABLED=1 ao ambiente.'
    );
    return;
  }
}
