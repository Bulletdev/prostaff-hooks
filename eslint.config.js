// Gate de estilo, complexidade e seguranca.
//
// Os limites numericos sao os mesmos que o prostaff-api cobra no RuboCop:
// complexidade ciclomatica ate 7 e metodo ate 50 linhas. Aprovar aqui com
// limite mais frouxo que o do projeto alvo seria o pior arranjo, porque o
// retrabalho ja teria sido pago.

const security = require('eslint-plugin-security');

module.exports = [
  { ignores: ['node_modules/**'] },

  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: {
        require: 'readonly',
        module: 'writable',
        exports: 'writable',
        process: 'readonly',
        console: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        URL: 'readonly',
      },
    },
    plugins: { security },
    rules: {
      ...security.configs.recommended.rules,

      // Este projeto le e escreve arquivo cujo caminho e sempre calculado
      // (raiz do projeto, relatorio de scanner, arquivo de sessao). A regra
      // marca todos eles e nao distingue um do outro: 24 avisos de ruido
      // treinam a pessoa a ignorar a saida do linter. O controle real de
      // caminho esta em domain-store.js, que sanitiza o id de sessao.
      'security/detect-non-literal-fs-filename': 'off',

      // Marca qualquer `obj[chave]` com chave variavel. Aqui as chaves saem de
      // tabelas constantes do proprio arquivo (dominios validos, campos do
      // relatorio, numeros de sinal), nunca de entrada externa.
      'security/detect-object-injection': 'off',

      complexity: ['error', 7],
      'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true }],

      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-console': 'off',
    },
  },

  {
    // O corpo de um describe() e uma lista de casos, nao fluxo de execucao:
    // limite de linhas e complexidade nao dizem nada ali. As regras de
    // seguranca continuam valendo.
    files: ['tests/**/*.js'],
    rules: {
      'max-lines-per-function': 'off',
      complexity: 'off',
      // Teste monta regex a partir da lista de dominios para provar que a
      // statusline cobre todos. A entrada e a constante do proprio codigo.
      'security/detect-non-literal-regexp': 'off',
    },
  },
];
