'use strict';
// Sintaxe e estrutura: cada <script> inline é compilado por new vm.Script (o mesmo parser do
// `node --check`), cada <style> passa por um leitor de chaves tolerante, as tags do documento
// precisam fechar e todo id procurado pelo código precisa existir no documento.

const path = require('path');
const vm = require('vm');
const html = require('./lib/html');
const css = require('./lib/css');
const reportar = require('./lib/reportar');

// Ids que o código procura mas o documento não tem, aceitos de propósito para o check
// nascer verde. Qualquer id novo que apareça sem estar aqui reprova o PR.
const IDS_DISPENSADOS = [
  {
    arquivo: 'battlefielders.html',
    id: 'btnBannerPct',
    motivo: 'sobra do 2D: a busca é protegida por if(p), o elemento nunca existiu nesta página',
  },
];

function dispensado(arquivo, id) {
  return IDS_DISPENSADOS.find((item) => item.arquivo === arquivo && item.id === id);
}

function conferirArquivo(arquivo, raiz) {
  const nome = path.relative(raiz, arquivo);
  const fonte = html.lerArquivo(arquivo);
  const falhas = [];
  const avisos = [];

  const scripts = html.extrairScripts(fonte);
  const estilos = html.extrairEstilos(fonte);

  for (const incompleto of [...scripts.incompletos, ...estilos.incompletos]) {
    falhas.push({ arquivo: nome, linha: incompleto.linha, mensagem: incompleto.mensagem });
  }

  const internos = scripts.blocos.filter((b) => !b.externo);
  if (!internos.length) {
    falhas.push({ arquivo: nome, linha: 1, mensagem: 'nenhum <script> inline: nada seria verificado' });
  }
  let bytes = 0;
  for (const bloco of internos) {
    bytes += bloco.codigo.length;
    try {
      new vm.Script(html.alinharLinhas(bloco), { filename: nome });
    } catch (erro) {
      const onde = reportar.localizarErro(erro, nome);
      falhas.push({
        arquivo: nome,
        linha: onde.linha || bloco.linha,
        coluna: onde.coluna,
        mensagem: 'erro de sintaxe no <script> da linha ' + bloco.linha + ': ' + String(erro && erro.message),
        trecho: onde.trecho,
      });
    }
  }

  if (!estilos.blocos.length) {
    falhas.push({ arquivo: nome, linha: 1, mensagem: 'nenhum <style>: o layout não seria verificado' });
  }
  for (const bloco of estilos.blocos) {
    for (const problema of css.conferirCss(bloco.codigo, bloco.linhaTexto)) {
      falhas.push({ arquivo: nome, linha: problema.linha, mensagem: 'CSS: ' + problema.mensagem });
    }
  }

  for (const problema of html.conferirTags(fonte)) {
    falhas.push({ arquivo: nome, linha: problema.linha, mensagem: 'estrutura: ' + problema.mensagem });
  }

  const disponiveis = html.idsDisponiveis(fonte);
  let procurados = 0;
  const faltando = new Map();
  for (const bloco of internos) {
    for (const procura of html.idsProcurados(bloco.codigo, bloco.linhaTexto)) {
      procurados++;
      if (disponiveis.has(procura.id)) continue;
      const isento = dispensado(nome, procura.id);
      if (isento) {
        avisos.push('id #' + procura.id + ' em ' + nome + ':' + procura.linha + ' ' + isento.motivo);
        continue;
      }
      if (!faltando.has(procura.id)) faltando.set(procura.id, []);
      faltando.get(procura.id).push(procura.linha);
    }
  }
  for (const [id, linhas] of faltando) {
    falhas.push({
      arquivo: nome,
      linha: linhas[0],
      mensagem:
        'id #' + id + ' procurado pelo código e ausente no documento (linhas ' + linhas.join(', ') + ')',
    });
  }

  return { arquivo: nome, falhas, avisos, resumo: { scripts: internos.length, estilos: estilos.blocos.length, bytes, ids: disponiveis.size, procurados } };
}

function principal() {
  const raiz = path.resolve(__dirname, '..');
  const arquivos = html.arquivosDoJogo(raiz);
  console.log('sintaxe e estrutura — ' + arquivos.length + ' página(s)');
  let ok = true;
  for (const arquivo of arquivos) {
    const resultado = conferirArquivo(arquivo, raiz);
    for (const aviso of resultado.avisos) console.log('  aviso ' + aviso);
    if (resultado.falhas.length === 0) {
      const r = resultado.resumo;
      console.log(
        '  OK   ' + resultado.arquivo + ' — ' + r.scripts + ' script inline (' + (r.bytes / 1024).toFixed(1) +
        ' KB), ' + r.estilos + ' <style>, ' + r.procurados + ' buscas de id, ' + r.ids + ' ids no documento',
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
    console.error('\nsintaxe FALHOU — o arquivo nem chega a ser executado pelo browser.');
    process.exit(1);
  }
  console.log('sintaxe ok');
}

module.exports = { conferirArquivo, principal, IDS_DISPENSADOS };
