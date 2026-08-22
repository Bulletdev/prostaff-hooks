// Persistencia do dominio ativo, por sessao.
//
// Era um arquivo global (~/.claude/.ps-domain): duas sessoes abertas em
// dominios diferentes sobrescreviam o badge uma da outra. Agora o session_id,
// que o runtime manda tanto no payload de hook quanto no stdin da statusline,
// faz parte do nome do arquivo.

const fs = require('fs');
const path = require('path');
const os = require('os');

const DIR = path.join(os.homedir(), '.claude', 'ps-domain');
const PREFIX = 'session-';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function fileFor(sessionId) {
  const safe = String(sessionId || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!safe) return null;
  return path.join(DIR, `${PREFIX}${safe}`);
}

function read(sessionId) {
  const file = fileFor(sessionId);
  if (!file) return null;
  try {
    return fs.readFileSync(file, 'utf8').trim() || null;
  } catch {
    return null;
  }
}

function write(sessionId, domain) {
  const file = fileFor(sessionId);
  if (!file) return false;
  try {
    fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, domain, { mode: 0o600 });
    prune();
    return true;
  } catch {
    return false;
  }
}

// Sessao encerrada nao avisa; varre o que passou de um dia.
function prune(now = Date.now()) {
  try {
    for (const name of fs.readdirSync(DIR)) {
      if (!name.startsWith(PREFIX)) continue;
      const full = path.join(DIR, name);
      try {
        if (now - fs.statSync(full).mtimeMs > MAX_AGE_MS) fs.unlinkSync(full);
      } catch { /* corrida com outra sessao, ignora */ }
    }
  } catch { /* diretorio ainda nao existe */ }
}

module.exports = { read, write, prune, fileFor, DIR };
