#!/usr/bin/env node
// SessionStart hook: detects active ProStaff domain and injects minimal context

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PROSTAFF_PATH = '/home/bullet/PROJETOS/prostaff-api';
const FLAG_FILE = path.join(process.env.HOME || '', '.claude', '.ps-domain');

if (!process.cwd().includes('prostaff-api')) process.exit(0);

const domain = detectDomain();

try {
  fs.writeFileSync(FLAG_FILE, domain, { mode: 0o600 });
} catch { /* silent — statusline optional */ }

const context = buildContext(domain);
if (context) process.stdout.write(context);

process.exit(0);

function detectDomain() {
  try {
    const status = execSync(`git -C ${PROSTAFF_PATH} status --short 2>/dev/null`, {
      encoding: 'utf8',
      timeout: 3000,
    });

    const files = status
      .split('\n')
      .map(l => l.trim().replace(/^\S+\s+/, ''))
      .filter(Boolean);

    if (files.length === 0) return 'general';

    const checks = [
      ['ai',        /modules\/ai_intelligence/],
      ['auth',      /modules\/authentication|auth_controller/],
      ['analytics', /analytics/],
      ['scouting',  /scouting/],
      ['matches',   /matches/],
      ['players',   /players/],
      ['infra',     /docker-compose|Dockerfile|\.github\/|Gemfile/],
      ['testing',   /^spec\//],
    ];

    for (const [d, pattern] of checks) {
      if (files.some(f => pattern.test(f))) return d;
    }
    return 'general';
  } catch {
    return 'general';
  }
}

function buildContext(domain) {
  const base =
    'ProStaff API: Rails 7.1, multi-tenant (organization_scoped obrigatorio em toda query), ' +
    'Codacy A- (219 offenses), complexity<=7, methods<=50 lines, sem emojis no codigo.';

  const domains = {
    ai:
      `${base}\n[PS:AI] Modulo ai_intelligence: DraftAnalyzer, SynergyCalculator, ` +
      `CounterCalculator, WinProbabilityCalculator. Tabelas: AiChampionVector, AiChampionMatrix. ` +
      `WebSocket: draft channel. Agent indicado: ai-intelligence-specialist.`,

    auth:
      `${base}\n[PS:AUTH] Modulo authentication: JWT, Pundit policies. ` +
      `CRITICO: sempre scope queries por organization. Sem MD5 (usar SHA256). ` +
      `SSRF: whitelist de regioes antes de qualquer URL externa. Agent: security-specialist.`,

    analytics:
      `${base}\n[PS:ANALYTICS] Analytics: PlayerPerformanceService. ` +
      `Eager loading obrigatorio (.includes). Cache 5min em dashboard/stats. ` +
      `Verificar N+1 antes de commitar. Agent: rails-api-engineer.`,

    scouting:
      `${base}\n[PS:SCOUTING] Scouting: organization_scoped() em tudo. ` +
      `Meilisearch para busca full-text. Statuses: watching/contacted/signed. Agent: rails-api-engineer.`,

    matches:
      `${base}\n[PS:MATCHES] Matches: Riot API + PandaScore. Jobs Sidekiq async. ` +
      `CircuitBreaker ativo no RiotApiService. Evitar N+1 em player_match_stats. ` +
      `Agents: rails-api-engineer + lol-domain-expert.`,

    players:
      `${base}\n[PS:PLAYERS] Players: sync via SyncPlayerJob (Sidekiq). ` +
      `Stats em player_match_stats. Riot API: whitelist de regioes. ` +
      `KDA: deaths.zero? guard obrigatorio. Agent: rails-api-engineer.`,

    infra:
      `${base}\n[PS:INFRA] Redis: 6380 local / 6379 prod. Docker Compose local, Coolify prod. ` +
      `Redis DNS: usar 'redis://redis:6379' (service name, nao hostname). ` +
      `WebSockets requerem mesma Docker network. Agent: devops-infra-specialist.`,

    testing:
      `${base}\n[PS:TEST] CRITICO: NUNCA usar DATABASE_URL de producao em testes. ` +
      `Usar .env.test (PostgreSQL local). Guard em rails_helper.rb aborta se URL contem ` +
      `'supabase' ou 'prod'. RSpec. Agent: qa-specialist.`,

    general:
      `${base}\n[PS:GENERAL] Patterns: Query Objects para filtros complexos (5+ params), ` +
      `Service Objects para logica de negocio, Concerns para models >150 linhas. ` +
      `YARD em controllers publicos e services principais.`,
  };

  return (domains[domain] || domains.general) + '\n';
}
