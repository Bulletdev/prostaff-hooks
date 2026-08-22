# De onde vieram estes arquivos

Saida real, capturada verbatim. Nenhum foi escrito a mao, e e esse o ponto: os
filtros deste repositorio foram escritos contra saida imaginada e por isso tres
deles nao funcionavam contra a saida de verdade. Numero de reducao so vale
alguma coisa se a entrada for o que a ferramenta realmente imprime.

Capturados em 2026-08-22 contra
[prostaff-api](https://github.com/Bulletdev/prostaff-api) (publico), com
RuboCop 1.81.1, Brakeman 8.0.4 e RSpec 3.13.

| arquivo | comando | exit |
|---|---|---|
| `rubocop-prostaff-api.txt` | `bundle exec rubocop` | 1 |
| `brakeman-prostaff-api.txt` | `bundle exec brakeman` | 3 |
| `brakeman-prostaff-api.json` | `bundle exec brakeman -f json -q` | 3 |
| `rspec-suite-real.txt` | `bundle exec rspec`, 3330 exemplos | 1 |
| `rspec-suite-nao-carrega.txt` | `bundle exec rspec`, apontando para o banco errado | 1 |
| `rails-migrate-138.txt` | `bundle exec rails db:migrate` em banco zerado | 0 |
| `docker-logs-postgres.txt` | `docker logs prostaff-test-pg` | 0 |
| `rspec-com-falhas.txt` | `rspec spec`, suite de 40 exemplos | 1 |

O run de `rspec-suite-real.txt` exclui `spec/models/roster_membership_spec.rb`,
que referencia uma constante inexistente. Um erro de carga aborta a suite
inteira no RSpec, entao esse arquivo sozinho zerava os 3330 exemplos - que e
exatamente o que `rspec-suite-nao-carrega.txt` registra, do outro lado.

O `rails db:migrate` rodou contra um banco descartavel criado so para a captura,
nunca contra o banco de desenvolvimento: em `config/database.yml` o ambiente de
development le `DATABASE_URL` do `.env`, que aponta para fora da maquina.

## Os dois arquivos de brakeman

O `ps-filter` injeta `-f json -q`, entao o filtro recebe o `.json`. Mas a linha
de base da medicao e o `.txt`: e o que apareceria na janela sem o plugin, porque
e o que a pessoa digitou. Medir contra o JSON de 12 KB, que so existe por causa
do plugin, inflaria a reducao de 91% para 98% comparando com um numero que
ninguem veria.

## O ultimo e o unico sintetico

`rspec-com-falhas.txt` saiu de um RSpec real, com specs escritas para o teste:
40 exemplos, 4 falhas de tipos diferentes (excecao, diff de hash, comparacao de
numero, comparacao de tamanho) e 1 pending. Existe para cobrir o extremo de
baixo, que os outros nao mostram.

Isso importa na leitura do numero: a reducao do RSpec depende de quanto a suite
fala, nao de uma constante. Suite pequena que falha em quatro exemplos comprime
44%, porque a saida ja era curta. A suite real, com 43 falhas em 3330 exemplos,
comprime 87%. Suite que nao carrega comprime 99%, porque repete o mesmo erro uma
vez por arquivo de spec.
