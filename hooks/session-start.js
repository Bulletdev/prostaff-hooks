#!/usr/bin/env node
// SessionStart hook: detects active ProStaff domain and injects minimal context
//
// Contrato do runtime: recebe { session_id, cwd, ... } em stdin; o stdout em
// texto puro entra no contexto que o modelo ve.

const { detect } = require('../lib/domain-detector');
const { isProstaffProject, railsVersion } = require('../lib/project');
const store = require('../lib/domain-store');

if (require.main === module) main();

function main() {
  let input = '';
  process.stdin.on('data', chunk => (input += chunk));
  process.stdin.on('end', () => handle(input));
  // SessionStart pode nao receber payload em versoes antigas; nao trava a sessao
  setTimeout(() => process.exit(0), 5000).unref();
}

function handle(input) {
  let payload = {};
  try {
    payload = JSON.parse(input) || {};
  } catch { /* segue com cwd do processo */ }

  const cwd = payload.cwd || process.cwd();
  if (!isProstaffProject(cwd)) process.exit(0);

  const domain = detect(cwd);
  store.write(payload.session_id, domain);

  process.stdout.write(buildContext(domain, cwd));
  process.exit(0);
}

function buildContext(domain, cwd) {
  // Versao lida do Gemfile.lock. Numero escrito a mao aqui envelhece calado:
  // este bloco afirmava "Rails 7.1" num projeto que ja estava em 7.2.
  const rails = railsVersion(cwd);
  const stack = rails ? `Rails ${rails}` : 'Rails (versao nao resolvida no Gemfile.lock)';

  const base =
    `ProStaff API: ${stack}, multi-tenant (organization_scoped obrigatorio em toda query), ` +
    'Codacy A-, complexity<=7, methods<=50 lines, sem emojis no codigo.';

  const domains = {
    ai:
      `[PS:AI] Modulo ai_intelligence: DraftAnalyzer, SynergyCalculator, ` +
      `CounterCalculator, WinProbabilityCalculator. Tabelas: AiChampionVector, AiChampionMatrix. ` +
      `WebSocket: draft channel. Agent indicado: ai-intelligence-specialist.`,

    auth:
      `[PS:AUTH] Modulo authentication: JWT, Pundit policies. ` +
      `CRITICO: sempre scope queries por organization. Sem MD5 (usar SHA256). ` +
      `SSRF: whitelist de regioes antes de qualquer URL externa. Agent: security-specialist.`,

    analytics:
      `[PS:ANALYTICS] Analytics: PlayerPerformanceService. ` +
      `Eager loading obrigatorio (.includes). Cache 5min em dashboard/stats. ` +
      `Verificar N+1 antes de commitar. Agent: rails-api-engineer.`,

    scouting:
      `[PS:SCOUTING] Scouting: organization_scoped() em tudo. ` +
      `Meilisearch para busca full-text. Statuses: watching/contacted/signed. Agent: rails-api-engineer.`,

    matches:
      `[PS:MATCHES] Matches: Riot API + PandaScore. Jobs Sidekiq async. ` +
      `CircuitBreaker ativo no RiotApiService. Evitar N+1 em player_match_stats. ` +
      `Agents: rails-api-engineer + lol-domain-expert.`,

    players:
      `[PS:PLAYERS] Players: sync via SyncPlayerJob (Sidekiq). ` +
      `Stats em player_match_stats. Riot API: whitelist de regioes. ` +
      `KDA: deaths.zero? guard obrigatorio. Agent: rails-api-engineer.`,

    messaging:
      `[PS:MESSAGING] Action Cable WebSocket. Stream isolado por organization_id. ` +
      `Auth via JWT no query param (nao no header). Redis adapter (reusa infraestrutura Sidekiq). ` +
      `Model Message + controller REST para historico. Agent: rails-api-engineer.`,

    infra:
      `[PS:INFRA] Redis: 6380 local / 6379 prod. Docker Compose local, Coolify prod. ` +
      `Redis DNS: usar 'redis://redis:6379' (service name, nao hostname). ` +
      `WebSockets requerem mesma Docker network. Agent: devops-infra-specialist.`,

    testing:
      `[PS:TEST] CRITICO: NUNCA usar DATABASE_URL de producao em testes. ` +
      `Usar .env.test (PostgreSQL local). Guard em rails_helper.rb aborta se URL contem ` +
      `'supabase' ou 'prod'. RSpec. Agent: qa-specialist.`,

    general:
      `[PS:GENERAL] Patterns: Query Objects para filtros complexos (5+ params), ` +
      `Service Objects para logica de negocio, Concerns para models >150 linhas. ` +
      `YARD em controllers publicos e services principais.`,
  };

  return `${base}\n${domains[domain] || domains.general}\n`;
}

module.exports = { buildContext };
