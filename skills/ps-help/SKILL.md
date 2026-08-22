---
name: help
description: Lista os comandos do plugin ProStaff Hooks e o que cada mecanismo faz. Use quando o usuario perguntar quais comandos ps existem.
disable-model-invocation: true
---

# ProStaff Hooks

## Comandos

| Comando | O que faz |
|---|---|
| `/ps:domain` | mostra o dominio ativo desta sessao |
| `/ps:domain <nome>` | forca um dominio |
| `/ps:check` | roda brakeman e rubocop com saida comprimida |
| `/ps:full` | explica como desligar a compressao |
| `/ps:help` | este menu |

Dominios validos: `ai`, `auth`, `analytics`, `scouting`, `matches`, `players`,
`messaging`, `infra`, `testing`, `general`.

## Mecanismos que rodam sozinhos

**Compressor de saida** (`PreToolUse`): intercepta `rspec`, `rubocop`,
`brakeman`, `bundler-audit`, `rails db:migrate` e `docker logs`, executa o
comando real e comprime a saida. O exit code do comando original e sempre
preservado, e nenhum filtro afirma "limpo" quando o comando falhou.

**Contexto de dominio** (`SessionStart`): detecta o modulo ativo pelo `git
status` e injeta so o recorte relevante das convencoes, em vez do `CLAUDE.md`
inteiro.

**Badge na statusline**: mostra `[PS:AI]`, `[PS:AUTH]` e afins. Precisa do
`statusLine` configurado no `settings.json`, o que o `install.sh` faz.

## Instrucoes

Mostre a tabela de comandos ao usuario. Inclua a secao de mecanismos apenas se
ele perguntar como o plugin funciona, e nao so quais comandos existem.
