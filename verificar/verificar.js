'use strict';
// Roda as três checagens em sequência e resume o resultado.
// Uso: node verificar/verificar.js        (ou node verificar/boot.js etc. isolado)
// Sai com código 1 na primeira checagem reprovada; zero dependências, zero rede.

const checagens = [
  { nome: 'boot smoke', modulo: require('./boot') },
  { nome: 'sintaxe e estrutura', modulo: require('./sintaxe') },
  { nome: 'declaração duplicada', modulo: require('./duplicadas') },
  { nome: 'PWA', modulo: require('./pwa') },
];

// `principal` pode ser síncrono (as três primeiras checagens) ou assíncrono (a do PWA, que
// precisa de microtarefas para rodar o service worker e o registro): o await cobre os dois.
async function principal() {
  const inicio = process.hrtime.bigint();
  const reprovadas = [];

  for (let indice = 0; indice < checagens.length; indice++) {
    const checagem = checagens[indice];
    console.log('\n=== ' + (indice + 1) + '/' + checagens.length + ' ' + checagem.nome + ' ===');
    let ok = false;
    try {
      ok = await checagem.modulo.principal();
    } catch (erro) {
      console.log('  FALHA ' + checagem.nome + ' estourou: ' + (erro && erro.stack ? erro.stack : erro));
      ok = false;
    }
    if (!ok) reprovadas.push(checagem.nome);
  }

  const segundos = Number(process.hrtime.bigint() - inicio) / 1e9;
  console.log('\n---');
  if (reprovadas.length === 0) {
    console.log('RESUMO: ' + checagens.length + '/' + checagens.length + ' checagens ok em ' + segundos.toFixed(1) + 's');
    return true;
  }
  console.log('RESUMO: ' + (checagens.length - reprovadas.length) + '/' + checagens.length +
    ' checagens ok em ' + segundos.toFixed(1) + 's — reprovadas: ' + reprovadas.join(', '));
  return false;
}

if (require.main === module) {
  principal().then((ok) => {
    if (!ok) process.exit(1);
  });
}

module.exports = { principal };
