---
name: ps-check
description: Roda brakeman + rubocop no ProStaff API com output comprimido
---

# ps-check

Roda as verificacoes de qualidade e seguranca do ProStaff API e reporta em formato comprimido.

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

Se os hooks estiverem ativos, o output sera comprimido automaticamente.
Se precisar rodar sem hooks:
```bash
node /home/bullet/PROJETOS/prostaff-hooks/bin/ps-filter.js brakeman -- brakeman -f json
node /home/bullet/PROJETOS/prostaff-hooks/bin/ps-filter.js rubocop -- bundle exec rubocop --format json
```

## Criterios ProStaff

- Brakeman HIGH/CRITICAL: bloquear PR
- Brakeman MEDIUM: revisar antes de merge
- RuboCop: target Codacy A+ (<10 offenses)
- Complexity >7: refatorar obrigatoriamente
- Methods >50 linhas: extrair
