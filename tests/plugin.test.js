// Conformidade do empacotamento como plugin.
//
// Os comandos `/ps:` nunca funcionaram, e o campo errado no payload era so o
// bug de baixo. O de cima: o TUI resolve `/alguma-coisa` contra o registry de
// comandos antes de submeter, e aborta com "Unknown command" se nao achar. Um
// hook de UserPromptSubmit nunca ve o texto.
//
// Comando com `:` no nome so existe como skill de plugin:
// `plugin/skills/<dir>/SKILL.md` vira `/<plugin>:<name>`, onde `name` vem do
// frontmatter e cai para o nome do diretorio. Estes testes fixam as duas
// pontas dessa regra.

const { test, describe } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MANIFEST = path.join(ROOT, '.claude-plugin', 'plugin.json');
const SKILLS_DIR = path.join(ROOT, 'skills');

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));

// O que precisa continuar sendo invocavel, e por qual diretorio
const COMANDOS = {
  'ps-help': 'help',
  'ps-domain': 'domain',
  'ps-check': 'check',
  'ps-full': 'full',
};

function frontmatter(dir) {
  const raw = fs.readFileSync(path.join(SKILLS_DIR, dir, 'SKILL.md'), 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};

  const out = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

describe('manifesto do plugin', () => {
  test('o nome do plugin e o prefixo dos comandos', () => {
    assert.strictEqual(manifest.name, 'ps', 'trocar isso renomeia todos os /ps:');
  });

  test('a versao bate com a do package.json', () => {
    // Dois arquivos declarando a mesma versao divergem em silencio: o
    // plugin.json ja tinha ido para 0.3.0 enquanto o package.json seguia em
    // 0.2.0, e nada acusava qual dos dois era o certo.
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.strictEqual(manifest.version, pkg.version);
  });

  test('declara onde estao skills e hooks', () => {
    assert.strictEqual(manifest.skills, './skills/');
    assert.strictEqual(manifest.hooks, './hooks/hooks.json');
  });

  test('os caminhos declarados existem', () => {
    assert.ok(fs.existsSync(SKILLS_DIR), 'skills/ declarado e ausente');
    assert.ok(fs.existsSync(path.join(ROOT, 'hooks', 'hooks.json')), 'hooks.json declarado e ausente');
  });
});

describe('resolucao dos comandos /ps:', () => {
  for (const [dir, nome] of Object.entries(COMANDOS)) {
    test(`/${manifest.name}:${nome} vem de skills/${dir}`, () => {
      const skillPath = path.join(SKILLS_DIR, dir, 'SKILL.md');
      assert.ok(fs.existsSync(skillPath), `skills/${dir}/SKILL.md nao existe`);

      const fm = frontmatter(dir);
      assert.strictEqual(fm.name, nome,
        `o frontmatter name decide o ultimo segmento do comando: esperado ${nome}`);
      assert.ok(fm.description, 'sem description a skill nao aparece direito no menu');
    });
  }

  test('nenhuma skill fica sem entrada esperada', () => {
    const dirs = fs.readdirSync(SKILLS_DIR)
      .filter(d => fs.existsSync(path.join(SKILLS_DIR, d, 'SKILL.md')));

    assert.deepStrictEqual(dirs.sort(), Object.keys(COMANDOS).sort(),
      'skill nova sem teste, ou diretorio removido sem atualizar a lista');
  });
});

describe('hooks do plugin', () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8')).hooks;

  test('nao registra UserPromptSubmit, que nunca poderia ver /ps:', () => {
    assert.strictEqual(hooks.UserPromptSubmit, undefined);
    assert.strictEqual(fs.existsSync(path.join(ROOT, 'hooks', 'user-prompt-submit.js')), false);
  });

  test('os scripts registrados existem', () => {
    for (const list of Object.values(hooks)) {
      for (const entry of list) {
        for (const h of entry.hooks) {
          const m = h.command.match(/\$\{CLAUDE_PLUGIN_ROOT\}\/(\S+?)"/);
          assert.ok(m, `comando sem CLAUDE_PLUGIN_ROOT: ${h.command}`);
          assert.ok(fs.existsSync(path.join(ROOT, m[1])), `script ausente: ${m[1]}`);
        }
      }
    }
  });

  test('usa CLAUDE_PLUGIN_ROOT, nunca caminho absoluto de uma maquina', () => {
    const raw = fs.readFileSync(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8');
    assert.doesNotMatch(raw, /\/home\/|\/Users\//);
  });
});

describe('bin/ps-domain.js, que as skills chamam', () => {
  const CLI = path.join(ROOT, 'bin', 'ps-domain.js');

  function run(...args) {
    const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 10_000 });
    return { out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), status: r.status };
  }

  test('sem sessao devolve uso e codigo diferente de zero', () => {
    const r = run();
    assert.notStrictEqual(r.status, 0);
    assert.match(r.err, /Usage/);
  });

  test('define e le o dominio da sessao', () => {
    assert.match(run('cli-sess-1', 'matches').out, /MATCHES/);
    assert.match(run('cli-sess-1').out, /Dominio ativo: MATCHES/);
  });

  test('sessoes diferentes nao se sobrescrevem', () => {
    run('cli-sess-a', 'ai');
    run('cli-sess-b', 'infra');
    assert.match(run('cli-sess-a').out, /AI/);
  });

  test('dominio invalido explica e nao grava', () => {
    const r = run('cli-sess-2', 'xpto');
    assert.match(r.out, /invalido/);
    assert.match(r.out, /matches/, 'precisa listar os validos');
    assert.match(run('cli-sess-2').out, /ainda nao detectado/, 'nao pode ter gravado');
  });

  test('input invalido sai 0 para a mensagem chegar ao usuario', () => {
    // Com codigo diferente de zero a injecao `!` da skill trata a saida como
    // erro de execucao e o usuario recebe silencio em vez da explicacao.
    // Verificado em sessao real: `/ps:domain xpto` nao imprimia nada.
    assert.strictEqual(run('cli-sess-3', 'xpto').status, 0);
  });

  test('sessao sem dominio nao inventa um valor', () => {
    assert.match(run('cli-sess-vazia').out, /ainda nao detectado/);
  });
});

describe('arvore de arquivos na documentacao', () => {
  // As duas arvores tinham envelhecido caladas: nenhuma listava `domain-store`,
  // `project`, `outcome` nem `bundler_audit`, e as duas mostravam uma skill so
  // quando ja eram quatro. Documento que descreve estrutura errada custa mais
  // que documento nenhum, porque parece certo.
  const arquivos = fs.readdirSync(path.join(ROOT, 'lib'))
    .filter(f => f.endsWith('.js'));

  // `lib/filters/` fica fora do readdir acima, porque `filters` e diretorio e
  // nao termina em `.js`. Era o buraco por onde o `bundler_audit` passava: o
  // filtro estava roteado no `ps-filter`, casado no `pre-tool-use`, e ausente
  // da tabela de comandos interceptados dos dois documentos.
  const filtros = fs.readdirSync(path.join(ROOT, 'lib', 'filters'))
    .filter(f => f.endsWith('.js'));

  for (const doc of ['README.md', 'PRD.md']) {
    test(`${doc} lista todo modulo de lib/`, () => {
      const texto = fs.readFileSync(path.join(ROOT, doc), 'utf8');
      for (const arquivo of arquivos) {
        assert.ok(texto.includes(arquivo), `${doc} nao menciona lib/${arquivo}`);
      }
    });

    test(`${doc} lista todo filtro de lib/filters/`, () => {
      const texto = fs.readFileSync(path.join(ROOT, doc), 'utf8');
      for (const arquivo of filtros) {
        assert.ok(texto.includes(arquivo),
          `${doc} nao menciona lib/filters/${arquivo}`);
      }
    });

    test(`${doc} lista toda skill`, () => {
      const texto = fs.readFileSync(path.join(ROOT, doc), 'utf8');
      for (const dir of Object.keys(COMANDOS)) {
        assert.ok(texto.includes(dir), `${doc} nao menciona skills/${dir}`);
      }
    });

    test(`${doc} nao manda configurar statusCommand`, () => {
      // A conformidade ja cobra que o `install.sh` escreva `statusLine`, mas o
      // README continuou mandando o leitor escrever `statusCommand` na mao por
      // quatro versoes depois do fix. O runtime ignora a chave em silencio, o
      // badge nunca aparece, e nao ha erro para investigar. Instrucao errada
      // quebra quem segue o documento, mesmo com o codigo certo.
      const texto = fs.readFileSync(path.join(ROOT, doc), 'utf8');
      const bloco = texto.split('```json').slice(1)
        .map(t => t.split('```')[0]).join('\n');
      assert.ok(!bloco.includes('statusCommand'),
        `${doc} tem exemplo de settings.json com statusCommand`);
    });
  }
});
