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

function addHook(section, entry) {
  settings.hooks[section] = settings.hooks[section] || [];
  const sig = JSON.stringify(entry);
  if (!settings.hooks[section].some(h => JSON.stringify(h) === sig)) {
    settings.hooks[section].push(entry);
  }
}

addHook('SessionStart', {
  hooks: [{ type: 'command', command: `node ${hooksDir}/hooks/session-start.js` }],
});

addHook('PreToolUse', {
  matcher: 'Bash',
  hooks: [{ type: 'command', command: `node ${hooksDir}/hooks/pre-tool-use.js` }],
});

// Nao ha hook de UserPromptSubmit. Os comandos /ps: sao skills do plugin: o
// TUI intercepta texto que comeca com `/` antes de virar prompt, entao um hook
// nunca chegaria a ver `/ps:help`.

// A chave e statusLine com { type, command }. A versao anterior instruia
// "statusCommand", que o runtime ignora, e o badge nunca aparecia.
if (!settings.statusLine) {
  settings.statusLine = { type: 'command', command: `${hooksDir}/statusline.sh` };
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
