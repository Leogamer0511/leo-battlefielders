'use strict';
// Controle de drift das tabelas: o servidor replica SKINS/LO/PASSE/ACHS/TIERS que só existiam no cliente.
// Uso: node testes/tabelas.js   — falha se servidor e os dois HTMLs divergirem em preço, pontos ou catálogo.
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const RAIZ = path.resolve(__dirname, '..');

// carrega o servidor sem abrir porta nem tocar em dados reais
process.env.DADOS = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-tabelas-'));
const { CONTEUDO } = require('../server.js');

const ok = [], falhou = [];
function checar(nome, cond, extra) {
  if (cond) { ok.push(nome); console.log('  ✅ ' + nome); }
  else { falhou.push(nome + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); console.log('  ❌ ' + nome + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}

// extrai o literal de um array a partir da declaração `const NOME=[` (contando colchetes, respeitando strings)
function extraiArray(fonte, declaracao) {
  const i = fonte.indexOf(declaracao);
  if (i < 0) throw new Error('não achei "' + declaracao + '"');
  const ini = fonte.indexOf('[', i);
  let nivel = 0, texto = null;
  for (let p = ini; p < fonte.length; p++) {
    const c = fonte[p];
    if (texto) {
      if (c === '\\') { p++; continue; }
      if (c === texto) texto = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { texto = c; continue; }
    if (c === '[') nivel++;
    else if (c === ']') { nivel--; if (!nivel) return fonte.slice(ini, p + 1); }
  }
  throw new Error('array não fecha: ' + declaracao);
}

function lerTabelas(html) {
  const fonte = fs.readFileSync(path.join(RAIZ, html), 'utf8');
  const valor = (nome, decl) => vm.runInNewContext('(' + extraiArray(fonte, decl) + ')', Object.create(null));
  return {
    skins: valor('SKINS', 'const SKINS=['),
    loadout: valor('LO', 'const LO=['),
    passe: valor('PASSE', 'const PASSE=['),
    conquistas: valor('ACHS', 'const ACHS=['),
    tiers: valor('TIERS', 'const TIERS=['),
    missoes: valor('MISSAO_POOL', 'const MISSAO_POOL=['),
    // catálogos de vestuário: só existem na versão 3D
    ...(html.includes('3d') ? {
      roupas: valor('ROUPAS', 'const ROUPAS=['),
      cabelos: valor('CABELOS', 'const CABELOS=['),
      oculos: valor('OCULOS', 'const OCULOS=['),
      bones: valor('BONES', 'const BONES=['),
      mochilas: valor('MOCHILAS', 'const MOCHILAS=[')
    } : {})
  };
}

const iguais = (a, b) => JSON.stringify(a) === JSON.stringify(b);

for (const html of ['battlefielders.html', 'battlefielders-3d.html']) {
  console.log('\n' + html);
  let t;
  try { t = lerTabelas(html); }
  catch (e) { falhou.push(html + ': ' + e.message); console.log('  ❌ ' + e.message); continue; }

  const skinsServidor = CONTEUDO.skins.map(s => [s.nome, s.c1, s.c2, s.preco]);
  const skinsCliente = t.skins.map(s => [s.nome, s.c1, s.c2, s.preco]);
  checar('SKINS (nome, cores e preço) iguais', iguais(skinsServidor, skinsCliente), { servidor: skinsServidor, cliente: skinsCliente });

  const loServidor = CONTEUDO.loadout.map(i => [i.item, i.nome, i.preco]);
  const loCliente = t.loadout.map(i => [i[0], i[1], i[2]]);
  checar('LO (itens e preços) igual', iguais(loServidor, loCliente), { servidor: loServidor, cliente: loCliente });

  const passeServidor = CONTEUDO.passe.map(p => [p.tier, p.pts, p.tipo, p.nome, p.c1 || null, p.c2 || null, p.cor || null]);
  const passeCliente = t.passe.map(p => [p.tier, p.pts, p.tipo, p.nome, p.c1 || null, p.c2 || null, p.cor || null]);
  checar('PASSE (tiers e pontos) igual', iguais(passeServidor, passeCliente), { servidor: passeServidor, cliente: passeCliente });

  const conqServidor = CONTEUDO.conquistas.map(c => c.id);
  const conqCliente = t.conquistas.map(c => c.id);
  checar('ACHS (ids) igual', iguais(conqServidor, conqCliente), { servidor: conqServidor, cliente: conqCliente });
  checar('ACHS paga 80 moedas no cliente e no servidor',
    CONTEUDO.conquistas.every(c => c.bonus === 80) && /c\.moedas=\(c\.moedas\|\|0\)\+80/.test(fs.readFileSync(path.join(RAIZ, html), 'utf8')));

  checar('TIERS (RP → liga) igual', iguais(CONTEUDO.tiers, t.tiers), { servidor: CONTEUDO.tiers, cliente: t.tiers });

  const misServidor = CONTEUDO.missoes.map(m => [m.id, m.meta]);
  const misCliente = t.missoes.map(m => [m.id, m.meta]);
  checar('MISSAO_POOL (id e meta) igual', iguais(misServidor, misCliente), { servidor: misServidor, cliente: misCliente });

  if (t.roupas) {
    const visual = [
      ['modelo', t.roupas], ['cabelo', t.cabelos], ['oculos', t.oculos],
      ['bone', t.bones], ['mochila', t.mochilas]
    ];
    for (const [campo, cliente] of visual) {
      const ids = cliente.map(x => x.id);
      checar('visual.' + campo + ' (catálogo do vestiário) igual',
        iguais(CONTEUDO.visual[campo], ids), { servidor: CONTEUDO.visual[campo], cliente: ids });
    }
  }
}

console.log('\n' + ok.length + ' ok / ' + falhou.length + ' falhas');
try { fs.rmSync(process.env.DADOS, { recursive: true, force: true }); } catch (e) {}
if (falhou.length) { console.log(falhou.join('\n')); process.exit(1); }
process.exit(0);
