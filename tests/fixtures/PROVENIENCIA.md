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
| `rspec-suite-nao-carrega.txt` | `bundle exec rspec`, sem banco de pe | 1 |
| `rspec-com-falhas.txt` | `rspec spec`, suite de 40 exemplos | 1 |

## Os dois arquivos de brakeman

O `ps-filter` injeta `-f json -q`, entao o filtro recebe o `.json`. Mas a linha
de base da medicao e o `.txt`: e o que apareceria na janela sem o plugin, porque
e o que a pessoa digitou. Medir contra o JSON de 12 KB, que so existe por causa
do plugin, inflaria a reducao de 91% para 98% comparando com um numero que
ninguem veria.

## O ultimo e o unico sintetico

`rspec-com-falhas.txt` saiu de um RSpec real, com specs escritas para o teste:
40 exemplos, 4 falhas de tipos diferentes (excecao, diff de hash, comparacao de
numero, comparacao de tamanho) e 1 pending. A suite do prostaff-api nao sobe sem
banco nesta maquina, e o cenario de suite que nao carrega ja esta coberto pelo
arquivo anterior.

Isso importa na leitura do numero: a reducao do RSpec depende de quanto a suite
fala, nao de uma constante. Suite pequena que falha em quatro exemplos comprime
pouco, porque a saida ja era curta. Suite que nao carrega comprime muito, porque
repete o mesmo erro uma vez por arquivo de spec.
