#!/usr/bin/env node
// ps-filter.js - Executa o comando original e comprime o output para Claude
// Usage: node ps-filter.js <filter-type> -- <command args...>
//
// Regra que nao se negocia: quem decide se o comando passou e o exit code.
// O filtro so extrai detalhe (quais testes falharam, quantas offenses).
// Comando morto por sinal ou timeout e falha, nunca 0.

const { spawnSync } = require('child_process');

const TIMEOUT_MS = 300_000;

// Sinais que interessam aqui; o resto cai no default 15 (SIGTERM)
const SIGNAL_NUMBERS = { SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGKILL: 9, SIGTERM: 15 };

// Carregados estaticamente: caminho errado falha no boot, em vez de cair em
// silencio para a saida bruta e ninguem notar que o filtro parou de rodar.
const FILTERS = {
  rspec:                 require('../lib/filters/rspec'),
  brakeman:              require('../lib/filters/brakeman'),
  rubocop:               require('../lib/filters/rubocop'),
  'bundler-audit':       require('../lib/filters/bundler_audit'),
  'docker-logs':         require('../lib/filters/docker'),
  'docker-compose-logs': require('../lib/filters/docker'),
  'rails-migrate':       require('../lib/filters/rails'),
};

const args = process.argv.slice(2);
const dashDash = args.indexOf('--');

if (args.length < 2 || dashDash === -1) {
  process.stderr.write('Usage: ps-filter.js <filter-type> -- <command...>\n');
  process.exit(1);
}

const filterType = args[0];
const cmdArgs = args.slice(dashDash + 1);
let fullCommand = cmdArgs.join(' ');

// Brakeman: `-f json` habilita o parse estruturado e `-q` tira o progresso.
//
// O `-q` nao e cosmetico. O brakeman escreve "Loading scanner...", "Parsing
// files..." e o resto no stderr, e o merge logo abaixo junta stderr no stdout:
// o relatorio deixava de ser JSON valido, o compressor caia no modo texto e o
// modo texto, contra JSON, devolve `output.slice(0, 500)`. Na pratica o modelo
// recebia o comeco de `checks_performed` e nenhum warning.
if (filterType === 'brakeman') {
  if (!/(-f|--format)\s+json/.test(fullCommand)) fullCommand += ' -f json';
  if (!/(^|\s)(-q|--(no-)?quiet)(\s|$)/.test(fullCommand)) fullCommand += ' -q';
}

const result = spawnSync('sh', ['-c', fullCommand], {
  encoding: 'utf8',
  stdio: ['inherit', 'pipe', 'pipe'],
  env: { ...process.env },
  timeout: TIMEOUT_MS,
});

const outcome = describe(result);

const stdout = result.stdout || '';
const stderr = result.stderr || '';
// Merge stderr only if not already present in stdout
const combined = stderr && !stdout.includes(stderr.slice(0, 40))
  ? stdout + '\n' + stderr
  : stdout;

process.stdout.write(render(combined, outcome));
process.exit(outcome.code);

// ---------------------------------------------------------------------------

// Traduz o resultado do spawn num veredito. Ausencia de status nunca vira 0.
function describe(r) {
  if (r.error && r.error.code === 'ETIMEDOUT') return fromTimeout();
  if (typeof r.status === 'number') return fromStatus(r.status);
  if (r.signal) return fromSignal(r.signal);
  return fromSpawnFailure(r);
}

function fromTimeout() {
  return {
    ok: false,
    code: 124,
    banner: `TIMEOUT: comando excedeu ${TIMEOUT_MS / 1000}s e foi morto. Saida parcial abaixo.`,
  };
}

function fromStatus(status) {
  return {
    ok: status === 0,
    code: status,
    banner: status === 0 ? null : `EXIT ${status}`,
  };
}

function fromSignal(signal) {
  const code = 128 + (SIGNAL_NUMBERS[signal] ?? 15);
  return { ok: false, code, banner: `KILLED por ${signal} (exit ${code})` };
}

// Nao conseguimos nem executar. Isso e falha, nao sucesso silencioso.
function fromSpawnFailure(r) {
  const why = r.error ? r.error.message : 'comando nao produziu status de saida';
  return { ok: false, code: 1, banner: `FALHA AO EXECUTAR: ${why}` };
}

function render(raw, outcome) {
  const body = applyFilter(raw, outcome);
  if (outcome.banner === null) return body;

  // O veredito vem do exit code e fica antes de qualquer resumo do filtro.
  const hint = `(saida bruta: rode o comando sem o ps-filter, ou com PS_HOOKS_DISABLED=1)`;
  return `${outcome.banner}\n${hint}\n\n${body}`;
}

function applyFilter(raw, outcome) {
  const filter = FILTERS[filterType];
  if (!filter) return raw;

  try {
    const compressed = filter.compress(raw, filterType, outcome);

    // Filtro que nao consegue explicar a falha nao pode esconder a saida bruta.
    if (!outcome.ok && !compressed.trim()) return raw;

    return compressed;
  } catch {
    // Filter error: fall back to raw output - never swallow results
    return raw;
  }
}
