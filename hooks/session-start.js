#!/usr/bin/env node
// SessionStart hook: detects active ProStaff domain and injects minimal context

const fs = require('fs');
const path = require('path');
const { detect } = require('../lib/domain-detector');

const FLAG_FILE = path.join(process.env.HOME || '', '.claude', '.ps-domain');

if (!process.cwd().includes('prostaff-api')) process.exit(0);

const domain = detect();

try {
  fs.writeFileSync(FLAG_FILE, domain, { mode: 0o600 });
} catch { /* silent — statusline optional */ }

const context = buildContext(domain);
if (context) process.stdout.write(context);

process.exit(0);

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

    messaging:
      `${base}\n[PS:MESSAGING] Action Cable WebSocket. Stream isolado por organization_id. ` +
      `Auth via JWT no query param (nao no header). Redis adapter (reusa infraestrutura Sidekiq). ` +
      `Model Message + controller REST para historico. Agent: rails-api-engineer.`,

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
