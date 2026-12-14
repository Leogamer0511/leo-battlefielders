'use strict';
// Gera os ícones do PWA (coroa âmbar no fundo escuro do jogo) sem nenhum asset externo:
// desenha em memória e escreve PNG com o zlib do Node (codificador PNG mínimo, sem dependência).
// Uso: node ferramentas/gerar-icones.js   → regrava icones/*.png
// A saída é determinística: rodar de novo gera bytes idênticos (nenhum ruído/aleatório).

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const RAIZ = path.join(__dirname, '..');
const SAIDA = path.join(RAIZ, 'icones');

// ---------- PNG mínimo (8 bits RGBA, sem filtro) ----------

const TABELA_CRC = (() => {
  const tabela = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c;
  }
  return tabela;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = TABELA_CRC[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloco(tipo, dados) {
  const tam = Buffer.alloc(4);
  tam.writeUInt32BE(dados.length, 0);
  const corpo = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo), 0);
  return Buffer.concat([tam, corpo, crc]);
}

function png(largura, altura, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0);
  ihdr.writeUInt32BE(altura, 4);
  ihdr[8] = 8; // profundidade de bit
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // filtro adaptativo
  ihdr[12] = 0; // sem entrelaçamento

  const passo = largura * 4;
  const linhas = Buffer.alloc((passo + 1) * altura);
  for (let y = 0; y < altura; y++) {
    linhas[y * (passo + 1)] = 0; // filtro "none"
    rgba.copy(linhas, y * (passo + 1) + 1, y * passo, y * passo + passo);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr),
    bloco('IDAT', zlib.deflateSync(linhas, { level: 9 })),
    bloco('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- desenho ----------

// Paleta do jogo: fundo #0a0f1e, âmbar #ffd23f, botões #ffd23f → #f5a623.
const FUNDO = [0x0a, 0x0f, 0x1e];
const GLOW = [0x1b, 0x2a, 0x46];
const AMBAR_TOPO = [0xff, 0xe0, 0x66];
const AMBAR_BASE = [0xf5, 0xa6, 0x23];
const FAIXA_TOPO = [0xf5, 0xa6, 0x23];
const FAIXA_BASE = [0xd9, 0x86, 0x00];

// Coroa de três pontas (a do logo), em coordenadas 0..1 do quadro de desenho.
const COROA = [
  [0.02, 0.30], [0.24, 0.66], [0.50, 0.06], [0.76, 0.66], [0.98, 0.30],
  [0.90, 0.74], [0.10, 0.74],
];
// Faixa da base, separada da coroa por um vão (o vão mostra o fundo e desenha o contorno).
const FAIXA = [
  [0.06, 0.84], [0.94, 0.84], [0.99, 1.10], [0.01, 1.10],
];
const ALTURA_QUADRO = 1.10;

function dentro(poligono, x, y) {
  let dentroAgora = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [xi, yi] = poligono[i];
    const [xj, yj] = poligono[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentroAgora = !dentroAgora;
  }
  return dentroAgora;
}

function misturar(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

// Desenha a coroa num bitmap RGBA. `escala` é a fração da largura ocupada pela coroa;
// `sangrar` liga/desliga o fundo de ponta a ponta (mascarável precisa do fundo inteiro).
function desenhar(tamanho, escala) {
  const amostras = 4; // 4×4 por pixel = borda suave
  const passo = tamanho * 4;
  const pixels = Buffer.alloc(passo * tamanho);
  const larguraCoroa = escala * tamanho;
  const alturaCoroa = larguraCoroa * ALTURA_QUADRO; // proporção do quadro de desenho
  const x0 = (tamanho - larguraCoroa) / 2;
  const y0 = (tamanho - alturaCoroa) / 2;

  for (let py = 0; py < tamanho; py++) {
    for (let px = 0; px < tamanho; px++) {
      let coroaCoberta = 0;
      let faixaCoberta = 0;
      const ambar = [0, 0, 0];
      const faixa = [0, 0, 0];

      // cor de fundo do pixel (com brilho radial âmbar no centro)
      const cx = (px + 0.5) / tamanho - 0.5;
      const cy = (py + 0.5) / tamanho - 0.5;
      const dist = Math.sqrt(cx * cx + cy * cy) / 0.72;
      const fundo = misturar(FUNDO, GLOW, Math.max(0, 1 - dist) * 0.55);

      for (let sy = 0; sy < amostras; sy++) {
        for (let sx = 0; sx < amostras; sx++) {
          const u = (px + (sx + 0.5) / amostras - x0) / larguraCoroa;
          const v = (py + (sy + 0.5) / amostras - y0) / larguraCoroa;
          const nu = u;
          const nv = v;

          if (dentro(COROA, nu, nv)) {
            coroaCoberta++;
            const t = Math.min(1, Math.max(0, (nv - 0.06) / 0.68));
            const c = misturar(AMBAR_TOPO, AMBAR_BASE, t);
            for (let i = 0; i < 3; i++) ambar[i] += c[i];
          }
          if (dentro(FAIXA, nu, nv)) {
            faixaCoberta++;
            const t = Math.min(1, Math.max(0, (nv - 0.84) / 0.26));
            const c = misturar(FAIXA_TOPO, FAIXA_BASE, t);
            for (let i = 0; i < 3; i++) faixa[i] += c[i];
          }
        }
      }

      const total = amostras * amostras;
      let cor = fundo;
      const aFaixa = faixaCoberta / total;
      if (aFaixa > 0) {
        cor = [0, 1, 2].map((i) => cor[i] + (faixa[i] / faixaCoberta - cor[i]) * aFaixa);
      }
      const aCoroa = coroaCoberta / total;
      if (aCoroa > 0) {
        cor = [0, 1, 2].map((i) => cor[i] + (ambar[i] / coroaCoberta - cor[i]) * aCoroa);
      }

      const o = py * passo + px * 4;
      pixels[o] = Math.round(cor[0]);
      pixels[o + 1] = Math.round(cor[1]);
      pixels[o + 2] = Math.round(cor[2]);
      pixels[o + 3] = 255;
    }
  }
  return png(tamanho, tamanho, pixels);
}

// tamanho do arquivo, escala da coroa, motivo
const ICONES = [
  { arquivo: 'icone-32.png', tamanho: 32, escala: 0.80, motivo: 'favicon' },
  { arquivo: 'icone-180.png', tamanho: 180, escala: 0.74, motivo: 'apple-touch-icon' },
  { arquivo: 'icone-192.png', tamanho: 192, escala: 0.74, motivo: 'manifesto 192' },
  { arquivo: 'icone-512.png', tamanho: 512, escala: 0.74, motivo: 'manifesto 512' },
  { arquivo: 'icone-maskable-512.png', tamanho: 512, escala: 0.60, motivo: 'manifesto maskable' },
  { arquivo: 'icone-maskable-192.png', tamanho: 192, escala: 0.60, motivo: 'manifesto maskable' },
];

function principal() {
  fs.mkdirSync(SAIDA, { recursive: true });
  const inicio = Date.now();
  for (const icone of ICONES) {
    const destino = path.join(SAIDA, icone.arquivo);
    const bytes = desenhar(icone.tamanho, icone.escala);
    fs.writeFileSync(destino, bytes);
    console.log(
      '  ' + icone.arquivo.padEnd(26) + String(icone.tamanho).padStart(4) + '×' +
        String(icone.tamanho).padEnd(4) + String(bytes.length).padStart(7) + ' B  ' + icone.motivo
    );
  }
  console.log('  ' + ICONES.length + ' ícones em ' + path.relative(RAIZ, SAIDA) + ' em ' + (Date.now() - inicio) + ' ms');
}

if (require.main === module) principal();

module.exports = { desenhar, png, crc32 };
