// Sincroniza a TABELA ÚNICA DE ARMAS (armas.js) para dentro dos dois jogos.
// Os HTMLs continuam sendo um arquivo só (é assim que o jogo é distribuído),
// então a tabela é copiada para um bloco marcado. Este script garante que o
// bloco seja sempre uma cópia exata de armas.js.
//
//   node ferramentas/sincronizar-armas.js          # reescreve os blocos
//   node ferramentas/sincronizar-armas.js --check  # só confere (sai com 1 se divergir)
'use strict';
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const FONTE = path.join(RAIZ, 'armas.js');
const ALVOS = [
  { arquivo: 'battlefielders.html', derivadas: 'const WEAPONS=armasDerivadas(1);' },
  { arquivo: 'battlefielders-3d.html', derivadas: 'const WEAPONS=armasDerivadas(1.36,true);' },
];
const INICIO = '// <TABELA-ARMAS>';
const FIM = '// </TABELA-ARMAS>';

function corpoFonte() {
  const src = fs.readFileSync(FONTE, 'utf8');
  const ini = src.indexOf('const TABELA_ARMAS = {');
  const fim = src.indexOf("if (typeof module !== 'undefined'");
  if (ini < 0 || fim < 0) throw new Error('armas.js sem TABELA_ARMAS ou sem module.exports');
  return src.slice(ini, fim).trimEnd();
}

const DERIVADAS = `
// Converte a tabela em objetos de arma prontos para o jogo.
// escala: o mundo 3D (2000x1200) é maior que a tela do 2D, então os projéteis
// andam proporcionalmente mais rápido. corNum: a 3D usa cor numérica do Three.js.
function armasDerivadas(escala,corNum){
  const out={};
  for(const k in TABELA_ARMAS){
    const t=TABELA_ARMAS[k];
    out[k]={nome:t.nome,dano:t.dano,pellets:t.pellets,cd:Math.max(1,Math.round(3600/t.rpm)),
      rpm:t.rpm,recarga:t.recarga,mag:t.pente,reserva:t.reserva,alcance:t.alcance,
      spd:t.spd*(escala||1),spread:t.spread,rar:t.rar,zoom:!!t.zoom,queda:t.queda,
      cor:corNum?parseInt(t.cor.slice(1),16):t.cor};
  }
  return out;
}`;

function bloco(alvo) {
  return [INICIO + ' gerado de armas.js por ferramentas/sincronizar-armas.js — não edite à mão',
    corpoFonte(), DERIVADAS, alvo.derivadas, FIM].join('\n');
}

function aplicar(alvo, check) {
  const caminho = path.join(RAIZ, alvo.arquivo);
  const html = fs.readFileSync(caminho, 'utf8');
  const i = html.indexOf(INICIO), j = html.indexOf(FIM);
  if (i < 0 || j < i) throw new Error(alvo.arquivo + ': marcadores <TABELA-ARMAS> não encontrados');
  const novo = html.slice(0, i) + bloco(alvo) + html.slice(j + FIM.length);
  if (novo === html) return false;
  if (!check) fs.writeFileSync(caminho, novo);
  return true;
}

module.exports = { ALVOS, INICIO, FIM, bloco };

if (require.main === module) {
  const check = process.argv.includes('--check');
  let divergentes = 0;
  for (const alvo of ALVOS) {
    const mudou = aplicar(alvo, check);
    if (check) {
      if (mudou) { divergentes++; console.error('✗ ' + alvo.arquivo + ': bloco de armas diferente de armas.js (rode node ferramentas/sincronizar-armas.js)'); }
      else console.log('✓ ' + alvo.arquivo + ': tabela de armas sincronizada');
    } else {
      console.log((mudou ? '↻ ' : '= ') + alvo.arquivo);
    }
  }
  if (check && divergentes) process.exit(1);
}
