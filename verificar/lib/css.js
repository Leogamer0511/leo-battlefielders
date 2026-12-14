'use strict';
// Parser de CSS tolerante. Não valida propriedades: só garante que o bloco fecha, ou seja,
// que uma regra nova não engoliu o resto da folha (o jeito clássico de quebrar o HUD).

const html = require('./html');

function conferirCss(texto, linhaInicial) {
  const problemas = [];
  let i = 0;
  let profundidade = 0;
  let linha = linhaInicial;
  const aberturas = [];

  while (i < texto.length) {
    const c = texto[i];
    if (c === '\n') {
      linha++;
      i++;
      continue;
    }
    if (c === '/' && texto[i + 1] === '*') {
      const fim = texto.indexOf('*/', i + 2);
      if (fim < 0) {
        problemas.push({ linha, mensagem: 'comentário /* aberto e nunca fechado' });
        return problemas;
      }
      linha += (texto.slice(i, fim).match(/\n/g) || []).length;
      i = fim + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      // String de CSS não atravessa linha; escapa com \. Tolerante: para no fim da linha.
      let j = i + 1;
      while (j < texto.length && texto[j] !== c && texto[j] !== '\n') {
        j += texto[j] === '\\' ? 2 : 1;
      }
      i = j < texto.length ? j + 1 : j;
      continue;
    }
    if (c === '{') {
      profundidade++;
      aberturas.push(linha);
      i++;
      continue;
    }
    if (c === '}') {
      if (profundidade === 0) {
        problemas.push({ linha, mensagem: '} sem bloco aberto' });
      } else {
        profundidade--;
        aberturas.pop();
      }
      i++;
      continue;
    }
    i++;
  }

  for (const aberta of aberturas) {
    problemas.push({ linha: aberta, mensagem: 'regra aberta com { e nunca fechada' });
  }
  return problemas;
}

function conferirArquivo(arquivo, raiz) {
  const fonte = html.lerArquivo(arquivo);
  const nome = require('path').relative(raiz, arquivo);
  const { blocos, incompletos } = html.extrairEstilos(fonte);
  const falhas = [];
  for (const incompleto of incompletos) {
    falhas.push({ arquivo: nome, linha: incompleto.linha, mensagem: incompleto.mensagem });
  }
  if (!blocos.length) {
    falhas.push({ arquivo: nome, linha: 1, mensagem: 'nenhum <style> encontrado' });
  }
  for (const bloco of blocos) {
    for (const problema of conferirCss(bloco.codigo, bloco.linhaTexto)) {
      falhas.push({ arquivo: nome, linha: problema.linha, mensagem: 'CSS: ' + problema.mensagem });
    }
  }
  return falhas;
}

module.exports = { conferirCss, conferirArquivo };
