// RSpec output compressor
// Keeps: failures (description + error + location), pending count, summary
// Drops: run options, progress dots, seed, deprecation boilerplate
//
// O veredito vem do exit code (outcome.ok), nunca do texto. RSpec que morre em
// LoadError imprime "0 examples, 0 failures" e sai com 1: ler so o texto vira
// "OK" para uma suite que nem carregou.

const RAW_TAIL_LINES = 25;
const ERROR_LINES_PER_FAILURE = 4;

function compress(output, _type, outcome) {
  const lines = output.split('\n');
  const summary = findSummaryLine(lines);
  const failures = extractFailures(output);
  const pending = extractPendingCount(output);

  if (passed(output, outcome)) {
    // Exit 0 mas o texto fala em falha: contradicao e bug do proprio filtro
    // ou do runner. Reporta os dois em vez de escolher em silencio.
    if (failures.length > 0 || textSuggestsFailure(output)) {
      return [
        'INCONSISTENTE: exit 0, mas a saida relata falha. Tratando como falha.',
        formatFailures(failures, pending, summary),
      ].join('\n');
    }
    return summary ? `OK: ${summary}` : 'All tests passed.';
  }

  // Falhou e nao conseguimos extrair nenhuma falha estruturada: normalmente e
  // erro de carga, sintaxe ou configuracao. Comprimir aqui esconde a causa.
  if (failures.length === 0) {
    return [
      'A suite falhou fora dos exemplos (erro de carga, sintaxe ou configuracao).',
      '',
      tail(lines, RAW_TAIL_LINES),
    ].join('\n');
  }

  return formatFailures(failures, pending, summary);
}

// Sem outcome (chamada direta, fora do ps-filter), cai para o texto.
function passed(output, outcome) {
  if (outcome && typeof outcome.ok === 'boolean') return outcome.ok;
  return !textSuggestsFailure(output);
}

function formatFailures(failures, pending, summary) {
  const parts = [];

  if (failures.length > 0) {
    parts.push(`FAILURES (${failures.length}):\n`);
    failures.forEach((f, i) => {
      parts.push(`${i + 1}) ${f.description}`);
      f.error.forEach(line => parts.push(`   ${line}`));
      if (f.location) parts.push(`   At: ${f.location}`);
      parts.push('');
    });
  }

  if (pending) parts.push(`PENDING: ${pending}`);
  if (summary) parts.push(`SUMMARY: ${summary}`);

  return parts.join('\n');
}

function textSuggestsFailure(output) {
  return output.includes('Failures:') || / [1-9]\d* failures?/.test(output);
}

// Backtrace de gem nao explica nada e ocupa a janela inteira: numa suite que
// nao carrega, as ultimas linhas sao todas caminho do rbenv e a causa real fica
// acima, fora do corte. Backtrace do proprio projeto (`# ./spec/...`) fica,
// porque aponta o arquivo culpado.
const GEM_BACKTRACE = /^#\s+\//;

function tail(lines, n) {
  return lines
    .map(l => l.trim())
    .filter(l => l && !GEM_BACKTRACE.test(l))
    .slice(-n)
    .join('\n');
}

function findSummaryLine(lines) {
  return (
    lines
      .map(l => l.trim())
      .find(l => /^\d+ examples?/.test(l)) || null
  );
}

function extractPendingCount(output) {
  const m = output.match(/(\d+) pending/);
  return m ? m[1] : null;
}

function extractFailures(output) {
  const failures = [];

  // Split on failure headers: "  1) Description"
  const failureSection = output.split(/^Failures:\s*$/m)[1] || '';
  const rawBlocks = failureSection.split(/^\s{1,4}\d+\)/m).filter(Boolean);

  for (const block of rawBlocks) {
    const blockLines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (blockLines.length === 0) continue;
    failures.push(parseFailure(blockLines));
  }

  return failures;
}

// Tudo entre a descricao e a linha de localizacao e o diagnostico. Guardar so a
// primeira linha que casa um padrao mantinha a expectativa
// ("expect(response).to have_http_status(:ok)") e jogava fora o que realmente
// explica a falha ("expected 200, got 500").
function parseFailure(blockLines) {
  const failure = {
    description: blockLines[0] || '(unknown)',
    error: [],
    location: null,
  };

  for (const line of blockLines.slice(1)) {
    if (/^#\s+\.\//.test(line)) {
      failure.location = line.replace(/^#\s+/, '');
      break;
    }
    if (/^#/.test(line)) continue;                       // resto do backtrace
    if (failure.error.length >= ERROR_LINES_PER_FAILURE) continue;
    failure.error.push(line.replace(/^Failure\/Error:\s*/, 'Failure: '));
  }

  return failure;
}

module.exports = { compress };
