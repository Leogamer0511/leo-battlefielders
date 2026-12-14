'use strict';
// Formatação comum das falhas: todo erro sai com arquivo, linha, coluna e a mensagem do
// motor — nada de "falhou" sem dizer onde.

function localizarErro(erro, nome) {
  const pilha = String((erro && erro.stack) || '');
  const linhas = pilha.split('\n');

  // Erro de compilação do V8: "arquivo:linha" e depois a linha de código com o ^.
  const cabecalho = /^(.+):(\d+)$/.exec(linhas[0] || '');
  if (cabecalho && cabecalho[1].endsWith(nome)) {
    // V8 imprime a linha do código e, logo abaixo, uma linha só com o ^ na coluna do erro.
    const marcador = linhas.slice(1, 4).find((l) => /^\s*\^+\s*$/.test(l));
    const coluna = marcador ? marcador.indexOf('^') + 1 : 0;
    return { linha: Number(cabecalho[2]), coluna, quadro: '', trecho: linhas[1] || '' };
  }

  // Erro de execução: primeiro quadro que aponta para o arquivo.
  const quadro = linhas.find((l) => l.includes(nome + ':'));
  if (quadro) {
    const achado = /:(\d+):(\d+)\)?\s*$/.exec(quadro.trim());
    if (achado) return { linha: Number(achado[1]), coluna: Number(achado[2]), quadro: quadro.trim() };
  }
  return { linha: 0, coluna: 0, quadro: quadro ? quadro.trim() : '' };
}

const LARGURA = 110;

function imprimirFalha({ arquivo, linha, coluna, mensagem, trecho, quadro }) {
  const local = coluna ? arquivo + ':' + linha + ':' + coluna : arquivo + ':' + linha;
  console.log('    ' + local + ': ' + mensagem);
  if (trecho) {
    const texto = String(trecho).replace(/\s+$/, '');
    const alvo = Math.max(0, (coluna || 1) - 1);
    const inicio = Math.max(0, alvo - 60);
    const janela = texto.slice(inicio, inicio + LARGURA);
    console.log('      ' + janela);
    console.log('      ' + ' '.repeat(Math.min(LARGURA - 1, Math.max(0, alvo - inicio))) + '^');
    return;
  }
  if (quadro) console.log('      em ' + quadro.replace(/^at\s+/, ''));
}

function falhasComErro(lista) {
  return lista.filter((f) => f.mensagem);
}

module.exports = { localizarErro, imprimirFalha, falhasComErro };
