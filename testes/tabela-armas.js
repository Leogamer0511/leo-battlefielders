// Teste da tabela única de armas (Node puro, sem dependências):  node testes/tabela-armas.js
// Garante que (1) os números fazem sentido, (2) a curva de queda é a esperada e
// (3) os blocos copiados dentro dos dois jogos são idênticos a armas.js.
'use strict';
const fs = require('fs');
const path = require('path');
const { TABELA_ARMAS, fatorQueda } = require('../armas.js');
const { ALVOS, INICIO, FIM, bloco } = require('../ferramentas/sincronizar-armas.js');

const RAIZ = path.join(__dirname, '..');
const ok = [], falhou = [];
function checar(nome, cond, extra) {
  if (cond) { ok.push(nome); console.log('  ✅ ' + nome); }
  else { falhou.push(nome + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); console.log('  ❌ ' + nome + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}

console.log('Tabela de armas');
const KEYS = Object.keys(TABELA_ARMAS);
checar('tem as 8 armas', KEYS.length === 8, KEYS);
for (const k of KEYS) {
  const w = TABELA_ARMAS[k];
  const campos = ['nome', 'dano', 'pellets', 'rpm', 'recarga', 'pente', 'reserva', 'alcance', 'spd', 'spread', 'cor', 'rar', 'queda'];
  const faltando = campos.filter(c => w[c] === undefined || w[c] === null);
  checar(k + ': campos completos', faltando.length === 0, faltando);
  checar(k + ': números positivos', w.dano > 0 && w.rpm > 0 && w.pente > 0 && w.reserva > 0 && w.alcance > 0
    && w.spd > 0 && w.recarga > 0 && w.pellets >= 1, w);
  checar(k + ': curva legível (perto < longe, 0 < mínimo < 1)', w.queda.perto < w.queda.longe && w.queda.minimo > 0 && w.queda.minimo < 1, w.queda);
  const cd = Math.max(1, Math.round(3600 / w.rpm));
  checar(k + ': cadência vira cooldown em quadros', cd >= 1 && cd <= 120, { rpm: w.rpm, cd });
}

console.log('\nQueda de dano');
const rifle = TABELA_ARMAS.rifle;
checar('dano cheio até o limite curto', fatorQueda(rifle, 0) === 1 && fatorQueda(rifle, rifle.queda.perto) === 1, fatorQueda(rifle, rifle.queda.perto));
checar('mínimo no limite longo', fatorQueda(rifle, rifle.queda.longe) === rifle.queda.minimo);
checar('piso do mínimo além do alcance', fatorQueda(rifle, rifle.queda.longe * 10) === rifle.queda.minimo);
const meio = fatorQueda(rifle, (rifle.queda.perto + rifle.queda.longe) / 2);
checar('linear no meio do trecho', Math.abs(meio - (1 + rifle.queda.minimo) / 2) < 1e-9, meio);
let monotona = true, anterior = 1;
for (let d = 0; d <= rifle.queda.longe + 200; d += 25) {
  const f = fatorQueda(rifle, d);
  if (f > anterior + 1e-12) monotona = false;
  anterior = f;
}
checar('curva é monotônica (nunca volta a subir)', monotona);
checar('arma sem curva devolve dano cheio', fatorQueda({}, 5000) === 1);
checar('SMG cai mais que sniper no longe', fatorQueda(TABELA_ARMAS.smg, 900) < fatorQueda(TABELA_ARMAS.sniper, 900));

console.log('\nBlocos dentro dos jogos');
for (const alvo of ALVOS) {
  const html = fs.readFileSync(path.join(RAIZ, alvo.arquivo), 'utf8');
  const i = html.indexOf(INICIO), j = html.indexOf(FIM);
  checar(alvo.arquivo + ': bloco <TABELA-ARMAS> presente', i >= 0 && j > i);
  if (i < 0 || j < i) continue;
  const dentro = html.slice(i, j + FIM.length);
  checar(alvo.arquivo + ': bloco igual a armas.js', dentro === bloco(alvo), { tamanhoHtml: dentro.length, tamanhoFonte: bloco(alvo).length });
  checar(alvo.arquivo + ': usa a tabela (não uma cópia solta)', /const WEAPONS=armasDerivadas\(/.test(html) && !/const WEAPONS=\{\s*pistola/.test(html));
}

console.log('\n' + ok.length + ' ok / ' + falhou.length + ' falhas');
if (falhou.length) console.log(falhou.join('\n'));
process.exit(falhou.length ? 1 : 0);
