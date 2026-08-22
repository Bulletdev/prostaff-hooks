#!/usr/bin/env bash
# Instala os hooks no settings.json do projeto alvo.
#
# Uso:  ./install.sh [caminho-do-projeto]
# Sem argumento, usa $PS_PROJECT_DIR ou o diretorio atual.

set -euo pipefail

HOOKS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="${1:-${PS_PROJECT_DIR:-$PWD}}"

if [[ ! -d "$PROJECT_DIR" ]]; then
  echo "erro: projeto nao encontrado: $PROJECT_DIR" >&2
  exit 1
fi

PROJECT_DIR="$(cd "$PROJECT_DIR" && pwd)"
SETTINGS_FILE="${PROJECT_DIR}/.claude/settings.json"

echo "ProStaff Hooks: instalando em ${SETTINGS_FILE}"

chmod +x "$HOOKS_DIR/statusline.sh"
chmod +x "$HOOKS_DIR/bin/ps-filter.js"

node - "$HOOKS_DIR" "$SETTINGS_FILE" << 'JSEOF'
const fs   = require('fs');
const path = require('path');

const [,, hooksDir, settingsFile] = process.argv;

// nosemgrep: javascript.lang.security.audit.non-literal-require.non-literal-require
// hooksDir e o diretorio deste proprio script, resolvido pelo bash com pwd.
const { shellArg, scriptIn } = require(path.join(hooksDir, 'lib', 'shell.js'));

// Script nosso que um comando ja gravado executa, com ou sem aspas.
const ourScript = command => scriptIn(command, hooksDir);

// Caminho que vai virar linha de comando precisa de aspas quando tem espaco.
// Sem isso, um clone em `/tmp/ps hooks` gerava `node /tmp/ps hooks/hooks/...`,
// que o shell le como dois argumentos: o hook nunca rodava e nada avisava.
const cmd = rel => `node ${shellArg(`${hooksDir}/${rel}`)}`;

let settings = {};
if (fs.existsSync(settingsFile)) {
  const raw = fs.readFileSync(settingsFile, 'utf8');
  try {
    settings = JSON.parse(raw);
  } catch (err) {
    // Sobrescrever configuracao que nao conseguimos ler apaga trabalho alheio.
    console.error(`erro: ${settingsFile} existe mas nao e JSON valido (${err.message}).`);
    console.error('corrija o arquivo ou mova ele antes de instalar.');
    process.exit(1);
  }

  const backup = `${settingsFile}.bak`;
  fs.writeFileSync(backup, raw);
  console.log('backup:', backup);
}

settings.hooks = settings.hooks || {};

// Deduplica pelo script que o comando executa, nao pela string inteira.
//
// Comparar a string fazia qualquer mudanca de formatacao virar uma segunda
// entrada apontando para o mesmo arquivo, e o hook passava a rodar duas vezes
// por evento. Foi o que aconteceria ao passar a citar os caminhos: toda
// instalacao existente ganharia um par do proprio hook.
//
// Atualiza o comando no lugar, sem trocar a entrada inteira, para nao levar
// junto hook alheio que alguem tenha mesclado na mesma entrada.
function addHook(section, entry) {
  const list = settings.hooks[section] || (settings.hooks[section] = []);
  const ours = entry.hooks[0].command;
  const script = ourScript(ours);

  for (const existing of list) {
    const hook = (existing.hooks || []).find(h => ourScript(h.command) === script);
    if (hook) {
      hook.command = ours;
      return;
    }
  }

  list.push(entry);
}

addHook('SessionStart', {
  hooks: [{ type: 'command', command: cmd('hooks/session-start.js') }],
});

addHook('PreToolUse', {
  matcher: 'Bash',
  hooks: [{ type: 'command', command: cmd('hooks/pre-tool-use.js') }],
});

// Nao ha hook de UserPromptSubmit. Os comandos /ps: sao skills do plugin: o
// TUI intercepta texto que comeca com `/` antes de virar prompt, entao um hook
// nunca chegaria a ver `/ps:help`.

// Remove registro nosso que aponta para script que nao existe mais.
//
// O installer so sabia adicionar. Quando o hook de UserPromptSubmit foi
// deletado do repositorio, a entrada continuou no settings.json de quem ja
// tinha instalado, e passou a falhar com "Cannot find module" a cada prompt
// digitado. Apagar o produtor sem limpar o consumidor deixa o erro na maquina
// de quem instalou, nao na de quem removeu.
//
// So mexe no que aponta para dentro deste diretorio: hook de terceiro fica.
//
// A comparacao e de string, nao de regex. Interpolar `hooksDir` num `new
// RegExp` fazia o diretorio virar padrao: um `+` no caminho do clone virava
// quantificador e a poda nao casava nada, sem erro e sem aviso, e um colchete
// nao balanceado derrubava a instalacao inteira com SyntaxError.
//
// `ourScript` ja devolve so o que aponta para dentro deste diretorio, com ou
// sem aspas. A extracao anterior parava no espaco, entao instalacao num
// caminho com espaco tinha o orfao invisivel para a poda.
function isOrphan(hook) {
  const script = ourScript(hook.command);
  return script !== null && !fs.existsSync(script);
}

function pruneOrphans() {
  let removed = 0;

  for (const [section, list] of Object.entries(settings.hooks)) {
    const kept = [];

    for (const entry of list) {
      // Entrada sem lista de hooks nao e nossa; passa intacta
      if (!Array.isArray(entry.hooks)) {
        kept.push(entry);
        continue;
      }

      // O filtro e por hook, nao por entrada. Antes, uma entrada com um hook
      // orfao e um vivo perdia os dois, apagando configuracao alheia junto.
      const hooks = entry.hooks.filter(h => {
        if (!isOrphan(h)) return true;
        removed++;
        return false;
      });

      if (hooks.length > 0) kept.push({ ...entry, hooks });
    }

    if (kept.length > 0) settings.hooks[section] = kept;
    else delete settings.hooks[section];
  }

  if (removed > 0) console.log(`removidos ${removed} hook(s) apontando para script inexistente`);
}

pruneOrphans();

// A chave e statusLine com { type, command }. A versao anterior instruia
// "statusCommand", que o runtime ignora, e o badge nunca aparecia.
//
// Statusline nossa e reescrita como os hooks, e por isso nao precisa de poda: o
// registro morto e substituido em vez de removido. Antes ela era o unico
// registro que o installer escrevia e nunca revisava, entao uma instalacao num
// caminho com espaco ficava com o comando quebrado para sempre e reinstalar nao
// consertava. Reescrever no lugar preserva chave alheia na mesma entrada.
// Statusline de terceiro fica intacta, exista o script dela ou nao.
const STATUSLINE = shellArg(`${hooksDir}/statusline.sh`);

if (!settings.statusLine) {
  settings.statusLine = { type: 'command', command: STATUSLINE };
} else if (ourScript(settings.statusLine.command) !== null) {
  settings.statusLine.command = STATUSLINE;
} else {
  console.log('statusLine ja configurado, mantido como esta.');
}

fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + '\n');
console.log('hooks instalados em:', settingsFile);
JSEOF

echo ""
echo "Reinicie o Claude Code para ativar."
echo "Para conferir: npm test  (suite de conformidade com a API do runtime)"
