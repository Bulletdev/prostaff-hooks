#!/usr/bin/env node
// Le ou define o dominio ativo de uma sessao.
//
// Usage: node ps-domain.js <session-id> [dominio]
//
// Existe porque a skill /ps:domain precisa de algo executavel para chamar. A
// versao anterior tentava fazer isso por hook de UserPromptSubmit, mas o TUI
// intercepta qualquer texto que comece com `/` antes de virar prompt: se o
// nome nao esta no registry de comandos, aborta com "Unknown command" e o hook
// nunca dispara. Comando com `:` no nome so existe como skill de plugin.

const store = require('../lib/domain-store');
const { VALID_DOMAINS, isValid } = require('../lib/domains');

const [sessionId, requested] = process.argv.slice(2);

if (!sessionId) {
  process.stderr.write('Usage: ps-domain.js <session-id> [dominio]\n');
  process.exit(2);
}

if (!requested) {
  const current = store.read(sessionId);
  process.stdout.write(current
    ? `Dominio ativo: ${current.toUpperCase()}`
    : 'Dominio ainda nao detectado nesta sessao. Passe um nome para definir.');
  process.exit(0);
}

const domain = requested.toLowerCase();

// Input invalido sai 0 de proposito. O comando fez o trabalho dele: validou e
// reportou. Sair diferente de zero faz a injecao de contexto da skill tratar a
// saida como erro de execucao, e a mensagem que explica o que houve nunca chega
// ao usuario, que fica so com silencio. Codigo diferente de zero aqui fica
// reservado para o que realmente falhou.
if (!isValid(domain)) {
  process.stdout.write(`Dominio invalido: ${requested}. Validos: ${VALID_DOMAINS.join(', ')}`);
  process.exit(0);
}

if (!store.write(sessionId, domain)) {
  process.stdout.write('Erro ao salvar o dominio.');
  process.exit(1);
}

process.stdout.write(`Dominio alterado para: ${domain.toUpperCase()}`);
process.exit(0);
