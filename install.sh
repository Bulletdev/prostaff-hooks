#!/usr/bin/env bash
set -e

HOOKS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SETTINGS_FILE="/home/bullet/PROJETOS/prostaff-api/.claude/settings.json"

echo "ProStaff Hooks: instalando..."

chmod +x "$HOOKS_DIR/statusline.sh"
chmod +x "$HOOKS_DIR/bin/ps-filter.js"

node - "$HOOKS_DIR" "$SETTINGS_FILE" << 'JSEOF'
const fs   = require('fs');
const path = require('path');

const [,, hooksDir, settingsFile] = process.argv;

let settings = {};
try {
  settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
} catch { /* new file */ }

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

addHook('UserPromptSubmit', {
  hooks: [{ type: 'command', command: `node ${hooksDir}/hooks/user-prompt-submit.js` }],
});

fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + '\n');
console.log('Hooks instalados em:', settingsFile);
JSEOF

echo ""
echo "Statusline (opcional) — adicione ao ~/.claude/settings.json:"
echo "  \"statusCommand\": \"${HOOKS_DIR}/statusline.sh\""
echo ""
echo "Reinicie o Claude Code para ativar."
