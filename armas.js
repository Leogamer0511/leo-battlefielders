// Battlefielders — TABELA ÚNICA DE ARMAS (fonte da verdade do balanceamento)
//
// Este arquivo é a única fonte dos números das armas. Ele é consumido por:
//   - server.js (validação do que chega pelo WebSocket);
//   - battlefielders.html e battlefielders-3d.html, através de um bloco gerado
//     por ferramentas/sincronizar-armas.js (os dois jogos continuam sendo um
//     arquivo só — o bloco fica copiado lá dentro).
// Depois de editar aqui, rode:  node ferramentas/sincronizar-armas.js
// O teste testes/tabela-armas.js falha se os blocos dos HTMLs ficarem diferentes.
//
// Campos
//   nome      — nome exibido no HUD
//   dano      — dano por projétil a queima-roupa (pellets multiplicam)
//   pellets   — projéteis por disparo
//   queda     — curva de dano por distância (px do mundo):
//               dano cheio até `perto`, cai em linha reta até `minimo` (fração do
//               dano) em `longe`, e nunca fica abaixo de `minimo`
//   rpm       — cadência de tiro (tiros por minuto)
//   recarga   — tempo de recarga em segundos
//   pente     — munição do pente
//   reserva   — munição de reserva que o jogador pode carregar
//   alcance   — distância máxima do projétil em px
//   spd       — velocidade do projétil em px/frame (@60 fps) no mundo 2D
//   spread    — dispersão em radianos (base)
//   cor       — cor do projétil (#rrggbb)
//   rar       — raridade (comum | raro | epico | lendario)
//   zoom      — luneta no botão direito
'use strict';

const TABELA_ARMAS = {
  pistola: {
    nome: 'Pistola', dano: 14, pellets: 1, rpm: 300, recarga: 1.1,
    pente: 12, reserva: 48, alcance: 700, spd: 11, spread: 0.05,
    cor: '#ffd23f', rar: 'comum',
    queda: { perto: 240, longe: 620, minimo: 0.55 },
  },
  rifle: {
    nome: 'Rifle', dano: 16, pellets: 1, rpm: 400, recarga: 1.6,
    pente: 25, reserva: 100, alcance: 1200, spd: 13, spread: 0.08,
    cor: '#ffb347', rar: 'raro',
    queda: { perto: 380, longe: 900, minimo: 0.6 },
  },
  smg: {
    nome: 'SMG', dano: 9, pellets: 1, rpm: 720, recarga: 1.4,
    pente: 30, reserva: 120, alcance: 620, spd: 12, spread: 0.14,
    cor: '#ffe08a', rar: 'comum',
    queda: { perto: 160, longe: 520, minimo: 0.45 },
  },
  escopeta: {
    nome: 'Escopeta', dano: 10, pellets: 6, rpm: 95, recarga: 2.2,
    pente: 8, reserva: 32, alcance: 420, spd: 9, spread: 0.3,
    cor: '#ff9e6d', rar: 'raro',
    queda: { perto: 120, longe: 340, minimo: 0.25 },
  },
  escopeta2: {
    nome: 'Escopeta Dupla', dano: 11, pellets: 8, rpm: 150, recarga: 2.4,
    pente: 2, reserva: 24, alcance: 380, spd: 9, spread: 0.34,
    cor: '#ff7b54', rar: 'epico',
    queda: { perto: 110, longe: 300, minimo: 0.2 },
  },
  sniper: {
    nome: 'Sniper', dano: 70, pellets: 1, rpm: 52, recarga: 2.6,
    pente: 5, reserva: 20, alcance: 2200, spd: 24, spread: 0.004,
    cor: '#9fd0ff', rar: 'epico',
    queda: { perto: 900, longe: 1600, minimo: 0.75 },
  },
  m82: {
    nome: 'M82', dano: 95, pellets: 1, rpm: 38, recarga: 3.2,
    pente: 4, reserva: 16, alcance: 2600, spd: 28, spread: 0.002,
    cor: '#c9a4ff', rar: 'lendario', zoom: true,
    queda: { perto: 1400, longe: 2200, minimo: 0.8 },
  },
  minigun: {
    nome: 'Minigun', dano: 11, pellets: 1, rpm: 1200, recarga: 3,
    pente: 60, reserva: 180, alcance: 1000, spd: 14, spread: 0.18,
    cor: '#ff4d6d', rar: 'lendario',
    queda: { perto: 300, longe: 800, minimo: 0.5 },
  },
};

// Fator de dano pela distância percorrida pelo projétil (px do mundo).
function fatorQueda(arma, d) {
  const q = arma && arma.queda;
  if (!q || !(d > q.perto)) return 1;
  if (d >= q.longe) return q.minimo;
  return 1 - (1 - q.minimo) * ((d - q.perto) / (q.longe - q.perto));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TABELA_ARMAS, fatorQueda };
}
