// Regra comum aos compressores: nenhum deles pode afirmar ausencia de problema
// quando o proprio comando falhou.
//
// Codigo diferente de zero nem sempre e erro: rubocop sai 1 quando acha
// offense, bundler-audit sai 1 quando acha vulnerabilidade, rspec sai 1 quando
// um exemplo falha. Nesses casos o resumo comprimido continua valendo, e e
// justamente o que interessa.
//
// O problema e o contrario: rubocop saindo 2 (erro de execucao) ainda imprime
// `"offense_count": 0` no JSON, e ler so isso devolve "clean" para um comando
// que nao inspecionou nada. Por isso o guard fica no ponto exato onde o filtro
// afirmaria que esta tudo limpo.

const TAIL_LINES = 20;

function failed(outcome) {
  return Boolean(outcome && outcome.ok === false);
}

function unverified(tool, output, lines = TAIL_LINES) {
  const tail = output
    .split('\n')
    .filter(l => l.trim())
    .slice(-lines)
    .join('\n');

  return `${tool}: o comando falhou, entao "sem achados" nao foi verificado.\n\n${tail}`;
}

module.exports = { failed, unverified, TAIL_LINES };
