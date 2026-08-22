// Fatos sobre o projeto lidos do projeto, nunca escritos a mao no prompt.
//
// O contexto injetado dizia "Rails 7.1" enquanto o Gemfile.lock diz 7.2.3.1 -
// e o proprio CLAUDE.md do prostaff-api se contradiz (linha 5 diz 7.1, linha 13
// diz 7.2.3). Versao escrita a mao em prompt envelhece calada. O lockfile nao.

const fs = require('fs');
const path = require('path');

const PROJECT_MARKER = 'prostaff-api';

function isProstaffProject(cwd) {
  return String(cwd || '').includes(PROJECT_MARKER);
}

// So aceita diretorio que existe de verdade. Caminho relativo, arquivo ou path
// inexistente cai para o cwd do processo em vez de virar base de busca.
function safeStart(cwd) {
  const candidate = String(cwd || '');

  try {
    if (path.isAbsolute(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
  } catch { /* nao existe ou sem permissao */ }

  return process.cwd();
}

// Resolve a raiz do projeto a partir do cwd do hook, sem path absoluto fixo:
// o default antigo apontava para um clone especifico e lia o Git do repositorio
// errado em qualquer worktree.
//
// nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
// A entrada passa por safeStart() e o unico efeito e ler um arquivo de nome
// fixo (Gemfile.lock) subindo a arvore. O hook ja roda como o usuario, no
// diretorio dele: nao ha fronteira de privilegio para atravessar aqui.
function projectRoot(cwd) {
  const start = safeStart(cwd);
  let dir = start;

  while (true) {
    // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
    if (fs.existsSync(path.join(dir, 'Gemfile.lock')) || fs.existsSync(path.join(dir, '.git'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}

// Versao do Rails pelo lockfile. Ausencia devolve null, nunca um chute.
function railsVersion(cwd) {
  // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
  const lock = path.join(projectRoot(cwd), 'Gemfile.lock');
  try {
    const content = fs.readFileSync(lock, 'utf8');
    const m = content.match(/^\s{4}rails \((\d+\.\d+)[\d.]*\)$/m);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

module.exports = { isProstaffProject, projectRoot, railsVersion, PROJECT_MARKER };
