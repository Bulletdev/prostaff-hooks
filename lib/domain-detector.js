// Domain detector - maps changed files to ProStaff API module domains
// Used by session-start.js; exported for testing
//
// O projeto vem do cwd da sessao. O default antigo era o path absoluto de um
// clone especifico, entao qualquer worktree ou segundo clone lia o git status
// do repositorio errado.

const { execFileSync } = require('child_process');
const { projectRoot } = require('./project');

const DOMAIN_PATTERNS = [
  // spec/ first - critical safety context overrides module context
  ['testing',   /^spec\//],
  ['ai',        /modules\/ai_intelligence/],
  ['auth',      /modules\/authentication|auth_controller/],
  ['analytics', /analytics/],
  ['scouting',  /scouting/],
  ['matches',   /matches/],
  ['players',   /players/],
  ['messaging', /channels\/|messaging/],
  ['infra',     /docker-compose|Dockerfile|\.github\/|Gemfile/],
];

function detect(cwd) {
  const root = projectRoot(cwd);

  try {
    // execFileSync sem shell: path com espaco ou aspas nao vira injecao
    const status = execFileSync('git', ['-C', root, 'status', '--short'], {
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });

    const files = status
      .split('\n')
      .map(l => l.trim().replace(/^\S+\s+/, ''))
      .filter(Boolean);

    if (files.length === 0) return 'general';

    for (const [domain, pattern] of DOMAIN_PATTERNS) {
      if (files.some(f => pattern.test(f))) return domain;
    }

    return 'general';
  } catch {
    return 'general';
  }
}

module.exports = { detect, DOMAIN_PATTERNS };
