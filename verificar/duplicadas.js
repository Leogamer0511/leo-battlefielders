'use strict';
// Guarda de declaração duplicada: o mesmo nome com const/let/function/class duas vezes no
// topo do escopo. É o que acontece quando dois PRs mexem no mesmo arquivo e um deles
// redeclara um nome que o outro já tinha criado — derruba a página inteira, sem aviso visual
// útil, e o erro aparece só no console do browser.

const path = require('path');
const html = require('./lib/html');
const { declaracoesTopo } = require('./lib/declaracoes');
const reportar = require('./lib/reportar');

// Nomes que o time aceita repetir, com motivo escrito. Vazio de propósito: hoje não há nenhum.
const PERMITIDOS = [];

function conferirArquivo(arquivo, raiz) {
  const nome = path.relative(raiz, arquivo);
  const fonte = html.lerArquivo(arquivo);
  const { blocos, incompletos } = html.extrairScripts(fonte);
  const falhas = [];
  const internos = blocos.filter((b) => !b.externo);

  for (const incompleto of incompletos) {
    falhas.push({ arquivo: nome, linha: incompleto.linha, mensagem: incompleto.mensagem });
  }
  if (!internos.length) {
    falhas.push({ arquivo: nome, linha: 1, mensagem: 'nenhum <script> inline: nada seria verificado' });
    return { arquivo: nome, falhas, total: 0 };
  }

  const declarados = new Map();
  let total = 0;
  for (const bloco of internos) {
    for (const declaracao of declaracoesTopo(bloco.codigo, bloco.linhaTexto)) {
      total++;
      if (!declarados.has(declaracao.nome)) declarados.set(declaracao.nome, []);
      declarados.get(declaracao.nome).push({ ...declaracao, bloco: bloco.linha });
    }
  }

  for (const [nomeDecl, ocorrencias] of declarados) {
    if (ocorrencias.length < 2) continue;
    if (PERMITIDOS.includes(nomeDecl)) continue;
    const mesmoBloco = ocorrencias.every((o) => o.bloco === ocorrencias[0].bloco);
    const descricao = ocorrencias
      .map((o) => o.tipo + ' na linha ' + o.linha + (mesmoBloco ? '' : ' (script que começa na linha ' + o.bloco + ')'))
      .join(' e ');
    falhas.push({
      arquivo: nome,
      linha: ocorrencias[1].linha,
      mensagem: "'" + nomeDecl + "' declarado " + ocorrencias.length + ' vezes no topo do escopo: ' + descricao,
    });
  }

  return { arquivo: nome, falhas, total, distintos: declarados.size };
}

function principal() {
  const raiz = path.resolve(__dirname, '..');
  const arquivos = html.arquivosDoJogo(raiz);
  console.log('declaração duplicada — ' + arquivos.length + ' página(s)');
  let ok = true;
  for (const arquivo of arquivos) {
    const resultado = conferirArquivo(arquivo, raiz);
    if (resultado.falhas.length === 0) {
      console.log(
        '  OK   ' + resultado.arquivo + ' — ' + resultado.total + ' declarações de topo, ' +
        resultado.distintos + ' nomes distintos',
      );
    } else {
      ok = false;
      console.log('  FALHA ' + resultado.arquivo);
      for (const falha of resultado.falhas) reportar.imprimirFalha(falha);
    }
  }
  return ok;
}

if (require.main === module) {
  if (!principal()) {
    console.error('\ndeclaração duplicada FALHOU — a página quebra no parse em qualquer browser.');
    process.exit(1);
  }
  console.log('declaração duplicada ok');
}

module.exports = { conferirArquivo, principal };
