// Domain detector — maps changed files to ProStaff API module domains
// Used by session-start.js; exported for testing

const { execSync } = require('child_process');

const PROSTAFF_PATH = '/home/bullet/PROJETOS/prostaff-api';

const DOMAIN_PATTERNS = [
  // spec/ first — critical safety context overrides module context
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

function detect(projectPath = PROSTAFF_PATH) {
  try {
    const status = execSync(`git -C ${projectPath} status --short 2>/dev/null`, {
      encoding: 'utf8',
      timeout: 3000,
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

module.exports = { detect, DOMAIN_PATTERNS, PROSTAFF_PATH };
