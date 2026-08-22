---
name: ps-check
description: Roda brakeman + rubocop no ProStaff API e reporta os resultados em formato comprimido, com os criterios de aprovacao do projeto.
---

# ps-check

## How It Works

`ps-check` roda os dois scanners estaticos do ProStaff API (Brakeman para seguranca, RuboCop para estilo/complexidade) com saida em JSON e passa cada saida pelo Command Compressor do `prostaff-hooks` (`bin/ps-filter.js`), que reduz o output em 60-90% mantendo so os warnings/offenses relevantes. Isso evita estourar o contexto com paginas de JSON quando o objetivo e so saber "ta verde ou nao". Se o hook `PreToolUse` do prostaff-hooks ja estiver ativo na sessao, a compressao acontece automaticamente em qualquer `bundle exec rubocop`/`brakeman` chamado via Bash - os comandos abaixo servem para rodar manualmente ou fora do hook.

## When to Activate

- Antes de finalizar qualquer implementacao nova (ver regra em `feedback_security_tests_before_deploy`)
- Antes de abrir ou atualizar um PR
- Quando o usuario pedir "roda o check", "checa qualidade", "roda brakeman/rubocop"
- Depois de uma refatoracao que toca varios arquivos `.rb`

## Passos

1. Execute brakeman com output JSON:
   ```bash
   brakeman -f json
   ```

2. Execute rubocop com output JSON:
   ```bash
   bundle exec rubocop --format json
   ```

3. Reporte no formato:
   ```
   BRAKEMAN: X warnings (H:n M:n L:n)
   [lista de HIGH e MEDIUM]

   RUBOCOP: X offenses em Y files
   TOP COPS:
   [lista agrupada por cop]
   ```

Se precisar rodar sem depender do hook automatico:
```bash
node /home/bullet/PROJETOS/prostaff-hooks/bin/ps-filter.js brakeman -- brakeman -f json
node /home/bullet/PROJETOS/prostaff-hooks/bin/ps-filter.js rubocop -- bundle exec rubocop --format json
```

## Criterios ProStaff (gate de aprovacao)

| Achado | Acao |
|---|---|
| Brakeman HIGH/CRITICAL | Bloquear PR - corrigir antes de prosseguir |
| Brakeman MEDIUM | Revisar antes de merge |
| RuboCop total | Meta Codacy A+ (<10 offenses) |
| Complexity >7 | Refatorar obrigatoriamente (extrair metodo/Query Object) |
| Metodo >50 linhas | Extrair |

## Examples

**Usuario pede "roda o check antes de commitar":**
Rode os 3 passos acima e reporte so o resumo comprimido - nao cole o JSON bruto na resposta.

**Refatoracao tocou 8 arquivos de controller:**
Rode `ps-check` no final, nao a cada arquivo - o gate e sobre o estado final do diff, nao incremental.

**Brakeman aponta 1 HIGH em SSRF:**
Trate como bloqueante. Nao sugerir suprimir com `brakeman:ignore` sem validar que e falso-positivo real (ver regra de whitelist de regioes no CLAUDE.md do projeto).

## Related

- Hook: `PreToolUse` do prostaff-hooks (compressao automatica de `bundle exec rspec/brakeman/rubocop`)
- Hook: `Stop` em `.claude/settings.local.json` (roda Brakeman+Semgrep async e a suite de pentest se a API estiver up)
- Agent: `security-specialist` - auditoria mais profunda (Pundit, multi-tenant, SSRF/SQLi/XSS)
