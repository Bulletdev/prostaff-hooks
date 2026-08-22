// Interpolacao de caminho em linha de comando.
//
// O installer gravava `node /tmp/ps hooks/hooks/session-start.js` quando o
// clone ficava num diretorio com espaco no nome: o shell lia dois argumentos,
// o hook nunca rodava e nada acusava. O mesmo valia para a reescrita do
// PreToolUse, que montava a chamada do ps-filter do mesmo jeito.
//
// Uma fonte so para as duas pontas. Quoting duplicado em dois arquivos diverge
// em silencio, que foi como a versao ja tinha divergido entre plugin.json e
// package.json.

// Caracteres que o shell nao interpreta. Caminho comum passa sem aspas, entao
// reinstalar por cima de instalacao antiga gera a mesma string que ja esta no
// disco, em vez de uma segunda entrada apontando para o mesmo script.
const SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;

// A aspa simples e a unica sequencia que precisa de tratamento dentro de aspas
// simples: ela fecha, escapa e reabre.
const ESCAPED_QUOTE = "'\\''";

// Aspas simples porque sao literais: nada dentro delas e expandido pelo shell.
function shellArg(value) {
  const s = String(value);
  if (s !== '' && SAFE.test(s)) return s;
  return `'${s.replace(/'/g, ESCAPED_QUOTE)}'`;
}

// Caminho de script dentro de `dir` que um comando ja montado executa, ou null.
//
// Localiza `dir` como substring em vez de quebrar o comando em tokens. Caminho
// com espaco so tem delimitador quando esta entre aspas, e a instalacao antiga
// gravou exatamente esse caminho sem aspas nenhuma: tokenizar devolvia um
// pedaco do caminho nos dois casos, e dois comandos rodando o mesmo arquivo
// pareciam apontar para arquivos diferentes.
//
// Serve para duas perguntas: "este comando ja e o meu?" (para nao instalar o
// mesmo hook duas vezes) e "este comando aponta para arquivo que sumiu?".
//
// Procura as duas formas em que o caminho pode estar gravado: crua e escapada
// para dentro de aspas simples. Sem a segunda, `scriptIn` nao reconhecia o que
// o proprio `shellArg` tinha acabado de escrever quando o diretorio tinha aspa
// no nome, e as duas pontas voltavam a discordar sobre o mesmo arquivo:
// reinstalar duplicava o hook e a poda nao enxergava o orfao.
function scriptIn(command, dir) {
  const c = String(command || '');
  const d = String(dir);

  for (const form of new Set([d, d.replace(/'/g, ESCAPED_QUOTE)])) {
    const start = c.indexOf(`${form}/`);
    if (start === -1) continue;

    // O `(?=...)` exige que a extensao termine num limite de verdade, senao um
    // diretorio chamado `foo.js.d` faria a extracao parar no meio do caminho.
    const m = c.slice(start).match(/^(.+?\.(?:js|sh))(?=$|["'\s])/);
    if (!m) continue;

    // Desfaz o escape so quando o caminho esta mesmo entre aspas simples. Fora
    // delas `'\''` e caminho literal, nao escape, e desfazer inventaria um
    // arquivo que nao existe.
    return c[start - 1] === "'"
      ? m[1].split(ESCAPED_QUOTE).join("'")
      : m[1];
  }

  return null;
}

module.exports = { shellArg, scriptIn };
