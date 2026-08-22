// Trava os numeros que o README publica, e o que eles significam.
//
// Reducao sozinha e uma metrica que se engana: um filtro que apaga tudo reduz
// 100%. Foi literalmente o que estava acontecendo antes desta medicao - o
// compressor do brakeman devolvia 500 caracteres de `checks_performed` e
// escondia o unico warning HIGH do projeto, com otimos 76% de reducao.
//
// Por isso cada cenario cobra as duas coisas: a reducao nao caiu e o sinal
// sobreviveu.

const { test, describe } = require('node:test');
const assert = require('node:assert');

const { FIXTURES, measure } = require('./measure');

describe('reducao medida contra saida real', () => {
  for (const fixture of FIXTURES) {
    describe(fixture.label, () => {
      const r = measure(fixture);

      test('o sinal sobrevive a compressao', () => {
        assert.deepStrictEqual(r.missing.map(String), [],
          `sumiu da saida comprimida:\n${r.output}`);
      });

      test(`reduz pelo menos ${(fixture.minReduction * 100).toFixed(0)}%`, () => {
        assert.ok(r.reduction >= fixture.minReduction,
          `reducao caiu para ${(r.reduction * 100).toFixed(1)}% ` +
          `(${r.before} -> ${r.after} caracteres)`);
      });

      test('a saida comprimida nao e maior que a original', () => {
        // Guarda contra o caso degenerado: filtro que so acrescenta banner a
        // uma saida ja curta gasta mais janela do que economiza.
        assert.ok(r.after < r.before, `${r.after} >= ${r.before}`);
      });
    });
  }
});
