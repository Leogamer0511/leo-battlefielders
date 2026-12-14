'use strict';
// Boot smoke: roda o <script> inteiro do HTML dentro de um navegador falso, aborta no
// primeiro requestAnimationFrame e exige que loop() tenha sido alcançado sem exceção.
// É a checagem que pega ReferenceError de TDZ (a tela preta do #59) e qualquer outra
// exceção que corte o boot no meio.

const path = require('path');
const vm = require('vm');
const html = require('./lib/html');
const sandbox = require('./lib/sandbox');
const reportar = require('./lib/reportar');

function rodarArquivo(arquivo, raiz) {
  const fonte = html.lerArquivo(arquivo);
  const nome = path.relative(raiz, arquivo);
  const { blocos, incompletos } = html.extrairScripts(fonte);
  const falhas = [];

  for (const incompleto of incompletos) {
    falhas.push({ arquivo: nome, linha: incompleto.linha, mensagem: incompleto.mensagem });
  }
  const internos = blocos.filter((b) => !b.externo);
  if (!internos.length) {
    falhas.push({ arquivo: nome, linha: 1, mensagem: 'nenhum <script> inline encontrado' });
    return { arquivo: nome, falhas, ok: false };
  }

  const ambiente = sandbox.criarAmbiente();
  const contexto = vm.createContext(ambiente.janela, { name: nome });
  try {
    vm.runInContext('globalThis.window = globalThis; globalThis.self = globalThis;', contexto);
  } catch (erro) {
    /* contexto já nasce com window/self; nada a fazer */
  }

  let parou = false;
  let alcancouLoop = false;
  let detalheLoop = '';

  for (const bloco of internos) {
    const codigo = html.alinharLinhas(bloco);
    let script;
    try {
      script = new vm.Script(codigo, { filename: nome });
    } catch (erro) {
      // Erro de sintaxe também derruba o boot: o browser não executa o bloco.
      const onde = reportar.localizarErro(erro, nome);
      falhas.push({
        arquivo: nome,
        linha: onde.linha || bloco.linha,
        coluna: onde.coluna,
        mensagem: 'erro de sintaxe no <script> da linha ' + bloco.linha + ': ' + String(erro.message),
        trecho: onde.trecho,
      });
      sandbox.limparTimers(ambiente.controle);
      return { arquivo: nome, falhas, ok: false };
    }
    try {
      script.runInContext(contexto, { timeout: 20000 });
    } catch (erro) {
      if (erro && erro[sandbox.PARAR]) {
        parou = true;
        alcancouLoop = ambiente.controle.dentroDoLoop;
        detalheLoop = ambiente.controle.pilhaRaf;
        break;
      }
      const onde = reportar.localizarErro(erro, nome);
      falhas.push({
        arquivo: nome,
        linha: onde.linha || bloco.linha,
        coluna: onde.coluna,
        mensagem: 'exceção durante o boot: ' + String(erro && erro.name) + ': ' + String(erro && erro.message),
        quadro: onde.quadro,
      });
      sandbox.limparTimers(ambiente.controle);
      return { arquivo: nome, falhas, ok: false };
    }
  }

  sandbox.limparTimers(ambiente.controle);

  if (!parou) {
    falhas.push({
      arquivo: nome,
      linha: internos[internos.length - 1].linha,
      mensagem: 'loop() nunca rodou: o script terminou sem chamar requestAnimationFrame (tela preta garantida)',
    });
    return { arquivo: nome, falhas, ok: false };
  }
  if (!alcancouLoop) {
    const quadro = String(detalheLoop).split('\n').find((l) => l.includes(nome)) || '(sem quadro)';
    falhas.push({
      arquivo: nome,
      linha: 1,
      mensagem:
        'requestAnimationFrame foi chamado fora de loop(), então loop() pode não ter rodado\n' +
        '      quadro: ' + quadro.trim(),
    });
    return { arquivo: nome, falhas, ok: false };
  }

  const externos = blocos.filter((b) => b.externo).map((b) => b.atributos);
  return { arquivo: nome, falhas, ok: true, externos, linhaScript: internos[0].linha };
}

function principal() {
  const raiz = path.resolve(__dirname, '..');
  const arquivos = html.arquivosDoJogo(raiz);
  console.log('boot smoke — ' + arquivos.length + ' página(s), primeiro requestAnimationFrame aborta a execução');
  let ok = true;
  for (const arquivo of arquivos) {
    const resultado = rodarArquivo(arquivo, raiz);
    if (resultado.ok) {
      const notas = resultado.externos.length ? ', ignorado: ' + resultado.externos.join(' ') : '';
      console.log('  OK   ' + resultado.arquivo + ' — loop() alcançado' + notas);
    } else {
      ok = false;
      console.log('  FALHA ' + resultado.arquivo);
      for (const falha of resultado.falhas) reportar.imprimirFalha(falha);
    }
  }
  return ok;
}

if (require.main === module) {
  const ok = principal();
  if (!ok) {
    console.error('\nboot smoke FALHOU — o jogo não chega ao primeiro quadro.');
    process.exit(1);
  }
  console.log('boot smoke ok');
}

module.exports = { rodarArquivo, principal };
