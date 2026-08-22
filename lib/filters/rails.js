// Rails command output compressor
// db:migrate: migration names + timing + errors only

const FALLBACK_TAIL = 5;
const PLAIN_TEXT_LIMIT = 500;

// Ate aqui o corpo de cada migration vai inteiro. Rodar uma migration e o caso
// do dia a dia, e ali o DDL que rodou e a resposta, nao ruido.
//
// Acima disso o corpo vira contagem. Num banco zerado o prostaff-api roda 138
// migrations e imprime 103 KB; guardando todo `--` e todo `-> 0.0075s` a
// compressao dava 5,8%, ou seja, o filtro era passthrough justamente no caso em
// que a janela precisava dele. O que interessa num run desses e quais rodaram e
// se alguma quebrou, nao cada `add_column` das 138.
const DETAIL_LIMIT = 5;

const HEADER = /^==\s+(\d+)\s+(\w+):\s*migrating/;
const FOOTER = /^==\s+(\d+)\s+(\w+):\s*migrated\s*\(([\d.]+s)\)/;
const OPERATION = /^(--|->)\s*\S/;
const PROBLEM = /error|failed|exception/i;
const STATUS = /up to date|no migrations to run|migrated/i;

function compress(output, mode) {
  if (mode === 'rails-migrate') return compressMigrate(output);
  return output.slice(0, PLAIN_TEXT_LIMIT);
}

function compressMigrate(output) {
  const { migrations, problems, status } = parse(output);

  if (migrations.length === 0 && problems.length === 0 && status.length === 0) {
    return tail(output);
  }

  return render(migrations, problems, status);
}

function parse(output) {
  const state = { migrations: [], problems: [], status: [], current: null };

  for (const line of output.split('\n')) {
    const t = line.trim();
    if (t) consume(t, state);
  }

  const { migrations, problems, status } = state;

  return { migrations, problems, status };
}

// A ordem das regras e o comportamento: DDL antes de erro, e nao o contrario.
// Uma migration do prostaff-api cria um CHECK com `type IN ('info', 'error')`,
// e a linha inteira virava "[ERROR]" so por conter a palavra. Erro de verdade
// do rails nao comeca com `--` nem com `->`.
function consume(t, state) {
  if (boundary(t, state)) return;

  if (state.current && OPERATION.test(t)) {
    state.current.operations.push(t);
    return;
  }

  if (PROBLEM.test(t)) {
    state.problems.push(t);
    return;
  }

  if (STATUS.test(t)) state.status.push(t);
}

// Abre e fecha a migration corrente. Devolve se a linha era uma das duas.
function boundary(t, state) {
  const header = t.match(HEADER);
  if (header) {
    state.current = { id: header[1], name: header[2], operations: [], time: null };
    state.migrations.push(state.current);
    return true;
  }

  const footer = t.match(FOOTER);
  if (!footer) return false;

  // Sem esta linha a migration nao terminou, e `time` fica null: e assim que o
  // render sabe qual delas quebrou.
  if (state.current) state.current.time = footer[3];
  state.current = null;
  return true;
}

function render(migrations, problems, status) {
  const lines = [];

  if (migrations.length > 0) {
    lines.push(`RAILS DB:MIGRATE: ${migrations.length} migrations, ${problems.length} erros`);
  }

  const detailed = migrations.length <= DETAIL_LIMIT;
  for (const m of migrations) lines.push(...describe(m, detailed));

  // Erro nunca e resumido: e a unica coisa na saida que exige acao.
  problems.forEach(p => lines.push(`[ERROR] ${p}`));
  status.forEach(s => lines.push(s));

  return lines.join('\n');
}

function describe(migration, detailed) {
  const { name, id, time, operations } = migration;

  // Sem linha de "migrated" a migration nao terminou, e o corpo dela vai
  // inteiro mesmo num run grande: e a que quebrou, entao e a que se quer ver.
  const incomplete = time === null;
  const lines = [`${id} ${name} (${incomplete ? 'NAO CONCLUIU' : time})`];

  if (detailed || incomplete) {
    operations.forEach(op => lines.push(`  ${op}`));
    return lines;
  }

  // Conta so o DDL. As linhas `-> 0.0075s` sao o tempo de cada operacao, e
  // somar as duas dobrava o numero: "2 linhas de DDL" para uma migration que
  // rodou um `enable_extension` so.
  const ddl = operations.filter(op => op.startsWith('--')).length;
  if (ddl > 0) lines.push(`  ${ddl} linha${ddl === 1 ? '' : 's'} de DDL`);

  return lines;

  return lines;
}

function tail(output) {
  return output
    .split('\n')
    .filter(l => l.trim())
    .slice(-FALLBACK_TAIL)
    .join('\n');
}

module.exports = { compress };
