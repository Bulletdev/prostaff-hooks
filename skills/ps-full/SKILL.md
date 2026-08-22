---
name: full
description: Explica como desligar a compressao de saida de CLI e ver o output bruto dos comandos. Use quando o usuario pedir a saida completa ou disser que o resumo escondeu algo.
disable-model-invocation: true
---

# Saida bruta (`/ps:full`)

A compressao e controlada por variavel de ambiente, entao nao da para desligar
de dentro da sessao: o hook roda em processo proprio e nao herda mudanca feita
aqui.

Para um comando so, prefixe com a variavel:

```bash
PS_HOOKS_DISABLED=1 bundle exec rspec spec/models
```

Para a sessao inteira, exporte antes de abrir o Claude Code:

```bash
export PS_HOOKS_DISABLED=1
claude
```

## Antes de desligar

Na maioria dos casos nao e preciso. O compressor ja preserva a saida bruta
quando o comando falha e o filtro nao consegue explicar a causa, e o exit code
real vem sempre no topo. Se o resumo pareceu esconder algo, vale reportar: e
bug do filtro, nao motivo para abrir mao da compressao.

## Instrucoes

Mostre ao usuario as duas formas acima. Se ele estiver investigando uma falha
especifica, sugira primeiro rodar so aquele comando com o prefixo, em vez de
desligar a sessao inteira.

Ao se referir a este comando, chame de `/ps:full`. O nome do diretorio
(`ps-full`) nao e o nome do comando.
