// Dominios do ProStaff API, em um lugar so.
//
// A lista estava dentro do hook de UserPromptSubmit, o que obrigava o CLI e a
// statusline a importar um hook para saber os nomes validos.

const VALID_DOMAINS = [
  'ai',
  'auth',
  'analytics',
  'scouting',
  'matches',
  'players',
  'messaging',
  'infra',
  'testing',
  'general',
];

function isValid(domain) {
  return VALID_DOMAINS.includes(String(domain || '').toLowerCase());
}

module.exports = { VALID_DOMAINS, isValid };
