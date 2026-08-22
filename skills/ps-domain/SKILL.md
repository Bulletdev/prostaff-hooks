---
name: domain
description: Mostra ou define o dominio ativo do ProStaff API nesta sessao. Use quando o usuario pedir para ver, trocar ou forcar o dominio de trabalho.
argument-hint: "[ai|auth|analytics|scouting|matches|players|messaging|infra|testing|general]"
disable-model-invocation: true
allowed-tools: Bash(node *)
---

# Dominio ativo

Sem argumento mostra o dominio detectado; com argumento forca um dominio.

!`node "${CLAUDE_PLUGIN_ROOT}/bin/ps-domain.js" "${CLAUDE_SESSION_ID}" $ARGUMENTS`

## Instrucoes

Reporte a saida acima ao usuario, tal como esta, em uma linha.

Se o dominio mudou, passe a seguir as convencoes daquele modulo pelo resto da
sessao. O bloco de contexto correspondente foi injetado no inicio da sessao pelo
hook de `SessionStart`; se voce nao o tem mais em contexto, releia o `CLAUDE.md`
do projeto na secao do modulo.

O dominio vale so para esta sessao. Outra sessao aberta em paralelo tem o dela.
