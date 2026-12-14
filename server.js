// Battlefielders — servidor de multiplayer (Node.js puro, sem dependências)
// Uso: node server.js          (porta padrão 8080, altere com PORT=xxxx)
// Amigos conectam pelo jogo: lobby > 🌐 JOGAR ONLINE > ws://SEU_IP:8080
'use strict';
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const WORLD = { w: 2000, h: 1200 };
const OBST = [[300,220,180,90],[1050,600,90,240],[1650,300,270,75],[600,1050,300,90],[1425,975,90,180],[225,780,90,180],[1875,750,210,90]];
// A tabela de armas é a mesma do cliente (armas.js): nome, cadência, pente,
// reserva e alcance saem de lá para o servidor validar o que chega.
const { TABELA_ARMAS } = require('./armas.js');
const WKEYS = Object.keys(TABELA_ARMAS);
const ITENS_LOADOUT = ['kit','parede','granada','flash','drone','municao'];

// Limites por padrão iguais aos do cliente: servidor só saneia o que chega.
const LIMITES = { k:5, p:3, g:4, f:3, d:1, a:100 };
function inteiro(v, max) {
  v = Number(v);
  return Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0;
}
function sanearInv(m) {
  return { k: inteiro(m.k, LIMITES.k), p: inteiro(m.p, LIMITES.p), g: inteiro(m.g, LIMITES.g),
           f: inteiro(m.f, LIMITES.f), d: inteiro(m.d, LIMITES.d), a: inteiro(m.a, LIMITES.a) };
}
function sanearArmas(lista) {
  const ok = Array.isArray(lista) ? lista.filter(k => WKEYS.includes(k)).slice(0, 3) : [];
  return ok.length ? ok : ['pistola'];
}
function sanearLoadout(lo) {
  const o = {};
  if (lo && typeof lo === 'object') for (const k of ITENS_LOADOUT) {
    const v = inteiro(lo[k], 9);
    if (v) o[k] = v;
  }
  return o;
}

// ===== CONTAS, SESSÕES E PERSISTÊNCIA (F1.1) =====
// Catálogo replicado do cliente: aqui é a fonte de preço. `node testes/tabelas.js` compara com os HTMLs.
const CONTEUDO = {
  skins: [
    { nome:'RAIO', c1:'#4cc9f0', c2:'#123a4a', preco:0 },
    { nome:'FÚRIA', c1:'#ff5b68', c2:'#4a1218', preco:0 },
    { nome:'NEON', c1:'#b366ff', c2:'#2a1050', preco:150 },
    { nome:'TÓXICA', c1:'#7dff5b', c2:'#1a4010', preco:200 },
    { nome:'OURO', c1:'#ffd23f', c2:'#4a3a05', preco:300 },
    { nome:'FANTASMA', c1:'#e8eefc', c2:'#39445c', preco:400 }
  ],
  loadout: [
    { item:'kit', nome:'🧰 Kit médico +1', preco:60 },
    { item:'parede', nome:'🧊 Parede de gel +1', preco:45 },
    { item:'granada', nome:'💣 Granada +1', preco:70 },
    { item:'flash', nome:'⚡ Flashbang +1', preco:50 },
    { item:'drone', nome:'🛸 Drone de reconhecimento', preco:100 },
    { item:'municao', nome:'🔧 Caixa de munição', preco:40 }
  ],
  passe: [
    { tier:1, pts:0, tipo:'roupa', nome:'Recruta', c1:'#4cc9f0', c2:'#23262e' },
    { tier:2, pts:2, tipo:'wskin', nome:'Dourada', cor:'#ffd23f' },
    { tier:3, pts:4, tipo:'roupa', nome:'Tropa Tóxica', c1:'#7dff5b', c2:'#1a4010' },
    { tier:4, pts:6, tipo:'wskin', nome:'Rubi', cor:'#ff3b5c' },
    { tier:5, pts:9, tipo:'roupa', nome:'Neon Rush', c1:'#b366ff', c2:'#2a1050' },
    { tier:6, pts:12, tipo:'wskin', nome:'Esmeralda', cor:'#3ddc63' },
    { tier:7, pts:15, tipo:'roupa', nome:'Fantasma', c1:'#e8eefc', c2:'#39445c' },
    { tier:8, pts:20, tipo:'wskin', nome:'Camuflada', cor:'#556b2f' }
  ],
  conquistas: [
    { id:'v1', nome:'Primeira Vitória', bonus:80 },
    { id:'k10', nome:'Exterminador', bonus:80 },
    { id:'hs100', nome:'Mira de Aço', bonus:80 },
    { id:'m100', nome:'Veterano', bonus:80 },
    { id:'bau10', nome:'Caçador de Tesouros', bonus:80 }
  ],
  tiers: [[0,'Bronze','#b08d57'],[200,'Prata','#c0c8d8'],[450,'Ouro','#ffd23f'],[750,'Platina','#7ae7ff'],[1100,'Diamante','#b366ff']],
  missoes: [
    { id:'partidas', meta:3 }, { id:'abates', meta:5 }, { id:'vitoria', meta:1 },
    { id:'revives', meta:1 }, { id:'baus', meta:2 }, { id:'headshots', meta:2 }
  ],
  limites: { kit:5, parede:3, granada:4, flash:3, drone:1 },
  // vesuário replicado do cliente 3D (ids das tabelas ROUPAS/CABELOS/OCULOS/BONES/MOCHILAS)
  visual: {
    modelo: ['padrao','camisa','jaqueta','moletom','colete','regata','neon','ouro'],
    cabelo: ['curto','medio','longo','rabo','moicano','espigao','careca','franja'],
    genero: ['m','f'],
    oculos: ['nenhum','redondo','quadrado','aviador','escuro','nerd'],
    bone: ['nenhum','bone','bone_invertido','bucket','boina','bandana'],
    mochila: ['nenhuma','pequena','media','grande','tatica','escolar']
  }
};

const DADOS = process.env.DADOS ? path.resolve(process.env.DADOS) : path.join(__dirname, 'dados');
const ARQ_ESTADO = path.join(DADOS, 'estado.json');
const ARQ_BAK = ARQ_ESTADO + '.bak';
const ARQ_TMP = ARQ_ESTADO + '.tmp';
const VERSAO_ESTADO = 1;
const TETO_ESTADO = 8 * 1024 * 1024;
const TETO_LOADOUT = 20;
const TETO_MOEDAS = 9999999;
const TETO_FOTO = 12 * 1024;
const TETO_MSG = 64 * 1024;
const TETO_BUFFER = 256 * 1024;
const VALIDADE_SESSAO = 90 * 24 * 60 * 60 * 1000;
const MAX_SESSOES = 5;
const TETO_MIGRACAO = { moedas: 50000, passPts: 60, partidas: 2000, abates: 50000, contadores: 5000 };

const RE_NICK = /^[A-Za-z0-9_.-]{2,14}$/;
const RE_HEX = /^#[0-9a-fA-F]{6}$/;
const RE_VISUAL = /^[a-z0-9_-]{1,24}$/;
const RE_FOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const CAMPOS_VISUAL = ['cores', 'modelo', 'cabelo', 'genero', 'oculos', 'bone', 'mochila', 'foto'];

let estado = null;
let timerSalvar = null;
let sujo = false;
let bakProtegido = false;

function agoraMs() { return Date.now(); }
function sha256(txt) { return crypto.createHash('sha256').update(String(txt)).digest('hex'); }
function temporadaCorrente() {
  if (process.env.TEMPORADA) return String(process.env.TEMPORADA).slice(0, 16);
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function normalizarNick(nick) {
  return String(nick).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function limitar(v, min, max, padrao) {
  const n = Number(v);
  if (!Number.isFinite(n)) return padrao;
  return Math.max(min, Math.min(max, Math.round(n)));
}
function idConta() {
  let id;
  do { id = 'c_' + crypto.randomBytes(5).toString('hex'); } while (estado.contas[id]);
  return id;
}

function estadoVazio() {
  return { versao: VERSAO_ESTADO, criado: agoraMs(), contas: {}, sessoes: {}, nomes: {}, partidas: [] };
}

function contaPadrao(nick, id) {
  return {
    id, nick, nickNorm: normalizarNick(nick), senha: null,
    criado: agoraMs(), visto: agoraMs(), seq: 0,
    moedas: 100, skins: ['RAIO', 'FÚRIA'], skin: 'RAIO', wskin: null,
    loadout: {}, inventario: { skins: [], wskins: [], roupas: [] },
    visual: { cores: { c1: '#4cc9f0', c2: '#23262e' }, modelo: 'padrao', cabelo: 'curto', genero: 'm',
              oculos: 'nenhum', bone: 'nenhum', mochila: 'nenhuma', foto: null },
    stats: { p: 0, v: 0, a: 0 }, rk: 0, lk: { wk: 0, k: 0 },
    passPts: 0, conq: [], hsT: 0, bausT: 0,
    missoes: { data: null, lista: [] },
    temporada: { id: temporadaCorrente(), rk: 0, p: 0, v: 0 },
    cla: null, amigos: [],
    migracao: { local: false, quando: null, rankedElegivel: true, origem: null },
    antiAbuso: { killsCreditadosHora: 0, janelaKills: 0, moedasSoloDia: 0, diaSolo: null,
                 ultimoRelatoSolo: 0, proxRecompensaEm: 0 }
  };
}

function NoCATALOGO(campo, valor, padrao) {
  return CONTEUDO.visual[campo].includes(valor) ? valor : padrao;
}

function sanearFoto(foto) {
  if (typeof foto !== 'string' || !RE_FOTO.test(foto)) return null;
  const b64 = foto.slice(foto.indexOf(',') + 1);
  const tamanho = Math.floor(b64.replace(/=+$/, '').length * 3 / 4);
  return tamanho <= TETO_FOTO ? foto : null;
}

// Invariantes de §5.4 num lugar só: toda conta passa por aqui antes de ir para o disco.
function sanearConta(c) {
  const base = contaPadrao(typeof c.nick === 'string' ? c.nick : 'Jogador', c.id);
  c.nick = base.nick.slice(0, 14);
  c.nickNorm = normalizarNick(c.nick);
  c.moedas = limitar(c.moedas, 0, TETO_MOEDAS, 0);
  c.seq = limitar(c.seq, 0, Number.MAX_SAFE_INTEGER, 0);
  c.skins = Array.isArray(c.skins)
    ? [...new Set(c.skins.filter(s => CONTEUDO.skins.some(x => x.nome === s)))]
    : [];
  if (!c.skins.length) c.skins = base.skins.slice();
  if (!c.skins.includes(c.skin)) c.skin = c.skins[0];
  c.wskin = typeof c.wskin === 'string' && RE_HEX.test(c.wskin) ? c.wskin : null;
  const lo = {};
  for (const k of ITENS_LOADOUT) {
    const v = limitar((c.loadout || {})[k], 0, TETO_LOADOUT, 0);
    if (v) lo[k] = v;
  }
  c.loadout = lo;
  const vis = c.visual && typeof c.visual === 'object' ? c.visual : {};
  const cores = vis.cores && typeof vis.cores === 'object' ? vis.cores : {};
  c.visual = {
    cores: { c1: RE_HEX.test(cores.c1) ? cores.c1 : base.visual.cores.c1,
             c2: RE_HEX.test(cores.c2) ? cores.c2 : base.visual.cores.c2 },
    modelo: NoCATALOGO('modelo', vis.modelo, base.visual.modelo),
    cabelo: NoCATALOGO('cabelo', vis.cabelo, base.visual.cabelo),
    genero: NoCATALOGO('genero', vis.genero, base.visual.genero),
    oculos: NoCATALOGO('oculos', vis.oculos, base.visual.oculos),
    bone: NoCATALOGO('bone', vis.bone, base.visual.bone),
    mochila: NoCATALOGO('mochila', vis.mochila, base.visual.mochila),
    foto: sanearFoto(vis.foto)
  };
  const st = c.stats && typeof c.stats === 'object' ? c.stats : {};
  c.stats = { p: limitar(st.p, 0, 10000000, 0), v: limitar(st.v, 0, 10000000, 0), a: limitar(st.a, 0, 100000000, 0) };
  if (c.stats.v > c.stats.p) c.stats.v = c.stats.p;
  c.rk = limitar(c.rk, 0, 100000, 0);
  c.passPts = limitar(c.passPts, 0, 1000000, 0);
  c.conq = Array.isArray(c.conq) ? [...new Set(c.conq.filter(x => CONTEUDO.conquistas.some(a => a.id === x)))] : [];
  c.hsT = limitar(c.hsT, 0, 1000000, 0);
  c.bausT = limitar(c.bausT, 0, 1000000, 0);
  c.amigos = Array.isArray(c.amigos)
    ? [...new Set(c.amigos.filter(id => typeof id === 'string' && id !== c.id && !!(estado && estado.contas && estado.contas[id])))].slice(0, 200)
    : [];
  const mis = c.missoes && typeof c.missoes === 'object' ? c.missoes : {};
  const lista = Array.isArray(mis.lista) ? mis.lista.slice(0, 4) : [];
  c.missoes = {
    data: typeof mis.data === 'string' ? mis.data.slice(0, 16) : null,
    lista: lista.map(m => {
      const def = CONTEUDO.missoes.find(x => x.id === (m && m.id)) || CONTEUDO.missoes[0];
      return { id: def.id, prog: limitar(m && m.prog, 0, def.meta, 0), recompensa: limitar(m && m.recompensa, 50, 140, 50) };
    })
  };
  const inv = c.inventario && typeof c.inventario === 'object' ? c.inventario : {};
  c.inventario = {
    skins: Array.isArray(inv.skins) ? inv.skins.filter(s => CONTEUDO.skins.some(x => x.nome === s)) : [],
    wskins: Array.isArray(inv.wskins) ? inv.wskins.filter(s => RE_HEX.test(s)) : [],
    roupas: Array.isArray(inv.roupas) ? inv.roupas.filter(s => typeof s === 'string').slice(0, 200) : []
  };
  if (!c.temporada || typeof c.temporada !== 'object') c.temporada = base.temporada;
  c.cla = c.cla && typeof c.cla === 'object'
    ? { id: String(c.cla.id || '').slice(0, 32), tag: String(c.cla.tag || '').slice(0, 5), nome: String(c.cla.nome || '').slice(0, 24) }
    : null;
  const mig = c.migracao && typeof c.migracao === 'object' ? c.migracao : base.migracao;
  c.migracao = {
    local: !!mig.local,
    quando: Number.isFinite(Number(mig.quando)) ? Number(mig.quando) : null,
    rankedElegivel: mig.rankedElegivel !== false,
    origem: typeof mig.origem === 'string' ? mig.origem.slice(0, 16) : null
  };
  const ab = c.antiAbuso && typeof c.antiAbuso === 'object' ? c.antiAbuso : base.antiAbuso;
  c.antiAbuso = {};
  for (const k of Object.keys(base.antiAbuso)) c.antiAbuso[k] = ab[k] === undefined ? base.antiAbuso[k] : ab[k];
  c.criado = limitar(c.criado, 0, Number.MAX_SAFE_INTEGER, base.criado);
  c.visto = limitar(c.visto, 0, Number.MAX_SAFE_INTEGER, base.visto);
  if (c.senha && (typeof c.senha !== 'object' || c.senha.alg !== 'scrypt')) c.senha = null;
  return c;
}

function normalizarEstado(bruto) {
  const s = estadoVazio();
  s.criado = limitar(bruto.criado, 0, Number.MAX_SAFE_INTEGER, s.criado);
  s.partidas = Array.isArray(bruto.partidas) ? bruto.partidas.slice(-200) : [];
  for (const [id, c] of Object.entries(bruto.contas || {})) {
    if (!c || typeof c !== 'object') continue;
    const conta = contaPadrao(typeof c.nick === 'string' ? c.nick : 'Jogador', typeof c.id === 'string' ? c.id : id);
    s.contas[conta.id] = sanearConta(Object.assign(conta, c, { id: conta.id }));
  }
  const t = agoraMs();
  for (const [hash, ses] of Object.entries(bruto.sessoes || {})) {
    if (!ses || typeof ses !== 'object' || !s.contas[ses.id]) continue;
    if (t - limitar(ses.visto, 0, t, 0) > VALIDADE_SESSAO) continue;
    s.sessoes[hash] = { id: ses.id, criado: limitar(ses.criado, 0, t, t),
                        visto: limitar(ses.visto, 0, t, t), ip: String(ses.ip || '').slice(0, 45) };
  }
  for (const [id, c] of Object.entries(s.contas)) {
    if (s.nomes[c.nickNorm] && s.nomes[c.nickNorm] !== id) {
      console.error('[alerta] nickNorm duplicado "' + c.nickNorm + '" — mantendo ' + s.nomes[c.nickNorm] + ', ignorando ' + id);
      continue;
    }
    s.nomes[c.nickNorm] = id;
  }
  return s;
}

function lerArquivoEstado(arq) {
  try {
    const obj = JSON.parse(fs.readFileSync(arq, 'utf8'));
    if (!obj || typeof obj !== 'object' || !obj.contas || typeof obj.contas !== 'object') throw new Error('formato inesperado');
    return { ok: true, obj };
  } catch (e) {
    return { ok: false, erro: e.message };
  }
}

function carregarEstado() {
  let bruto = null, origem = 'novo';
  try { fs.mkdirSync(DADOS, { recursive: true }); }
  catch (e) { console.error('[alerta] não consegui criar ' + DADOS + ': ' + e.message); }
  if (fs.existsSync(ARQ_ESTADO)) {
    const r = lerArquivoEstado(ARQ_ESTADO);
    if (r.ok) { bruto = r.obj; origem = 'estado.json'; }
    else {
      bakProtegido = true;
      const guarda = ARQ_ESTADO + '.corrompido-' + agoraMs();
      console.error('[alerta] ' + ARQ_ESTADO + ' ilegível (' + r.erro + ') — nada foi apagado');
      try { fs.copyFileSync(ARQ_ESTADO, guarda); console.error('[alerta] cópia preservada em ' + guarda); }
      catch (e) { console.error('[alerta] não consegui copiar o arquivo ilegível: ' + e.message); }
    }
  }
  if (!bruto && fs.existsSync(ARQ_BAK)) {
    const r = lerArquivoEstado(ARQ_BAK);
    if (r.ok) { bruto = r.obj; origem = 'estado.json.bak'; console.warn('[aviso] recuperado do backup ' + ARQ_BAK); }
    else console.error('[alerta] backup também ilegível: ' + r.erro);
  }
  if (bruto) {
    // diagnóstico antes de sanear: aponta o que estava errado em vez de corrigir calado
    diagnosticos = verificarInvariantes(bruto.contas, bruto.nomes, bruto.sessoes);
    if (diagnosticos.length) {
      registrarErro('estado carregado com ' + diagnosticos.length + ' violação(ões) de invariante: ' +
        diagnosticos.slice(0, 5).map(d => (d.conta || '?') + '/' + d.campo + ': ' + d.problema).join('; '));
    }
  }
  estado = normalizarEstado(bruto || estadoVazio());
  console.log('[conta] estado carregado (' + origem + '): ' +
    Object.keys(estado.contas).length + ' contas, ' + Object.keys(estado.sessoes).length + ' sessões');
  // primeiro boot: o arquivo nasce já com o esqueleto (§12)
  if (origem === 'novo' || origem === 'estado.json.bak') salvarEstado();
  if (origem !== 'novo') {
    try { ultimoFlush = fs.statSync(ARQ_ESTADO).mtimeMs; } catch (e) { ultimoFlush = agoraMs(); }
    backupAgora('abertura do servidor');
  }
  // o boot saneia o que carregou: se havia violação, o arquivo é regravado já limpo
  if (diagnosticos.length) salvarEstado();
}

function agendarSalvar() {
  sujo = true;
  if (timerSalvar) return;
  timerSalvar = setTimeout(() => { timerSalvar = null; salvarEstado(); }, 400);
  if (timerSalvar.unref) timerSalvar.unref();
}

function salvarEstado() {
  try {
    estado.versao = VERSAO_ESTADO;
    const json = JSON.stringify(estado);
    if (json.length > TETO_ESTADO) {
      console.warn('[alerta] estado.json com ' + Math.round(json.length / 1024) + ' KB — hora de migrar de estratégia (spec §5.1)');
    }
    fs.mkdirSync(DADOS, { recursive: true });
    if (!bakProtegido && fs.existsSync(ARQ_ESTADO)) { try { fs.copyFileSync(ARQ_ESTADO, ARQ_BAK); } catch (e) {} }
    fs.writeFileSync(ARQ_TMP, json);
    fs.renameSync(ARQ_TMP, ARQ_ESTADO);
    sujo = false;
    ultimoFlush = agoraMs();
    return true;
  } catch (e) {
    console.error('[erro] falha ao salvar ' + ARQ_ESTADO + ': ' + e.message);
    return false;
  }
}

function salvarAgora() {
  if (timerSalvar) { clearTimeout(timerSalvar); timerSalvar = null; }
  return salvarEstado();
}

// ----- senha e sessão -----

const PARAMS_SCRYPT = { N: 16384, r: 8, p: 1 };

function hashSenha(senha) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(senha, salt, 32, PARAMS_SCRYPT);
  return { alg: 'scrypt', N: PARAMS_SCRYPT.N, r: PARAMS_SCRYPT.r, p: PARAMS_SCRYPT.p,
           salt: salt.toString('base64'), hash: hash.toString('base64') };
}

function confereSenha(senha, guardado) {
  if (!guardado || guardado.alg !== 'scrypt') return false;
  if (typeof guardado.salt !== 'string' || typeof guardado.hash !== 'string') return false;
  try {
    const esperado = Buffer.from(guardado.hash, 'base64');
    if (!esperado.length) return false;
    const calc = crypto.scryptSync(senha, Buffer.from(guardado.salt, 'base64'), esperado.length,
      { N: guardado.N || PARAMS_SCRYPT.N, r: guardado.r || PARAMS_SCRYPT.r, p: guardado.p || PARAMS_SCRYPT.p });
    return calc.length === esperado.length && crypto.timingSafeEqual(calc, esperado);
  } catch (e) {
    return false;
  }
}

function criarSessao(conta, ip) {
  const token = crypto.randomBytes(32).toString('base64url');
  const hash = sha256(token);
  const t = agoraMs();
  estado.sessoes[hash] = { id: conta.id, criado: t, visto: t, ip: String(ip || '').slice(0, 45) };
  const minhas = Object.entries(estado.sessoes)
    .filter(([, s]) => s.id === conta.id)
    .sort((a, b) => a[1].visto - b[1].visto);
  while (minhas.length > MAX_SESSOES) delete estado.sessoes[minhas.shift()[0]];
  conta.visto = t;
  agendarSalvar();
  return token;
}

function sessaoPorToken(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 128) return null;
  const hash = sha256(token);
  const ses = estado.sessoes[hash];
  if (!ses) return null;
  const conta = estado.contas[ses.id];
  if (!conta || agoraMs() - Number(ses.visto || 0) > VALIDADE_SESSAO) {
    delete estado.sessoes[hash];
    agendarSalvar();
    return null;
  }
  ses.visto = agoraMs();
  conta.visto = ses.visto;
  agendarSalvar();
  return { conta, hash };
}

// ----- freio de tentativas (§8) -----

const LIMITE_LOGIN_IP = { janela: 10 * 60 * 1000, max: 5 };
const LIMITE_LOGIN_NICK = { janela: 60 * 60 * 1000, max: 10 };
const LIMITE_CADASTRO_IP = { janela: 60 * 60 * 1000, max: 5 };
const falhasIp = new Map();
const falhasNick = new Map();
const cadastrosIp = new Map();

function falhasNaJanela(mapa, chave, janela) {
  const t = agoraMs();
  const lista = (mapa.get(chave) || []).filter(x => t - x < janela);
  if (lista.length) mapa.set(chave, lista); else mapa.delete(chave);
  return lista.length;
}

function registrarFalha(mapa, chave, janela) {
  const t = agoraMs();
  const lista = (mapa.get(chave) || []).filter(x => t - x < janela);
  lista.push(t);
  mapa.set(chave, lista);
  if (mapa.size > 5000) mapa.delete(mapa.keys().next().value);
  return lista.length;
}

// ===== CRÉDITO DE PARTIDA (F2) =====
// O servidor decide a recompensa; o cliente só pede e mostra. Tudo idempotente: o crédito de abate
// acontece uma vez por morte, e o resultado do solo passa pelo `seq` da conta (replay não credita).
const CREDITO = {
  abate: 10,                 // 🪙 por abate creditado (spec §6.4)
  passeAbate: 1,
  rpAbate: 2,
  tetoAbatesHora: 60,
  janelaPar: 10 * 60 * 1000,
  esperaPar: 3000,
  esperaVitima: 8000,
  distanciaMax: 1400,
  decaimento: [10, 5, 2, 0], // 1º, 2º, 3º... crédito ao mesmo par dentro de 10 min
  minimoPartida: 60 * 1000,  // partida mais curta que isso não conta (anti farm de reconexão)
  rpPenalidade: 6,
  mortesPenalidade: 5,
  solo: { moedasPorAbate: 10, vitoria: 100, tetoDia: 150, intervalo: 8 * 60 * 1000, maxAbates: 40 }
};

const paresAbate = new Map();   // conta|vitima -> {t, n}
const vitimaAbate = new Map();  // vitima -> t do último crédito sofrido

function chaveDupla(matador, vitima) {
  return matador + '>' + (vitima.conta || 'n:' + vitima.nick);
}

// Credita um abate ao matador. Devolve o resumo ou null quando o abate não é creditável.
function creditarAbate(matador, vitima) {
  if (!matador || !vitima || matador === vitima) return null;
  if (!matador.conta) return null;                       // visitante não progride
  const conta = estado.contas[matador.conta];
  if (!conta) return null;
  if (!matador.emPartida || !vitima.emPartida) return null;
  // a morte em si é o evento (o cliente manda "morri"): aqui só se valida quem matou e o quão plausível é
  if (!(Number(matador.est.hp) > 0)) return null;         // morto não mata
  const dist = Math.hypot((Number(matador.est.x) || 0) - (Number(vitima.est.x) || 0),
                          (Number(matador.est.y) || 0) - (Number(vitima.est.y) || 0));
  if (Number.isFinite(dist) && dist > CREDITO.distanciaMax) return null;

  const t = agoraMs();
  const ab = conta.antiAbuso;
  if (t - Number(ab.janelaKills || 0) > 3600000) { ab.janelaKills = t; ab.killsCreditadosHora = 0; }

  // mesmo par: espera de 3 s e decaimento dentro de 10 min
  const chave = chaveDupla(conta.id, vitima);
  const par = paresAbate.get(chave) || { t: 0, n: 0 };
  if (t - par.t < CREDITO.esperaPar) return null;
  const mesmoCiclo = t - par.t < CREDITO.janelaPar;
  const n = mesmoCiclo ? par.n : 0;

  // vítima: no máximo um crédito a cada 8 s (contra farm com cúmplice em paralelo)
  const chaveV = vitima.conta || ('n:' + vitima.nick);
  if (t - Number(vitimaAbate.get(chaveV) || 0) < CREDITO.esperaVitima) return null;

  const valor = CREDITO.decaimento[Math.min(n, CREDITO.decaimento.length - 1)];
  const tetado = Number(ab.killsCreditadosHora || 0) >= CREDITO.tetoAbatesHora;

  paresAbate.set(chave, { t, n: n + 1 });
  vitimaAbate.set(chaveV, t);
  if (paresAbate.size > 20000) paresAbate.delete(paresAbate.keys().next().value);
  if (vitimaAbate.size > 20000) vitimaAbate.delete(vitimaAbate.keys().next().value);

  const ganho = tetado ? 0 : valor;
  conta.stats.a = limitar(conta.stats.a, 0, 100000000, 0) + 1;   // o abate conta mesmo sem moeda
  const ganhoPasse = ganho > 0 ? CREDITO.passeAbate : 0;
  if (ganho > 0) {
    conta.moedas = limitar(conta.moedas + ganho, 0, TETO_MOEDAS, 0);
    conta.passPts = limitar(conta.passPts + ganhoPasse, 0, 1000000, 0);
    ab.killsCreditadosHora = Number(ab.killsCreditadosHora || 0) + 1;
  }
  // RP só em ranqueada e com a conta elegível (importação local zera a elegibilidade)
  let rp = 0;
  if (matador.ranked && conta.migracao.rankedElegivel !== false && ganho > 0) {
    rp = CREDITO.rpAbate;
    conta.rk = limitar(conta.rk + rp, 0, 100000, 0);
  }
  const wk = Math.floor(t / 2592000000);
  if (!conta.lk || conta.lk.wk !== wk) conta.lk = { wk, k: 0 };
  conta.lk.k = Number(conta.lk.k || 0) + 1;
  agendarSalvar();
  matador.abatesCreditados = (matador.abatesCreditados || 0) + 1;
  if (ganho > 0) console.log('[econ] ' + conta.id + ' abate de ' + vitima.nick + ' +' + ganho + ' 🪙 (total ' + conta.moedas + ')');
  auditar('abate', conta, { vitima: vitima.nick, valor: ganho, moedas: conta.moedas, rp, motivo: tetado ? 'teto horário atingido' : 'abate online' });
  return { moedas: conta.moedas, passe: conta.passPts, ganho, rp, tetado, valor };
}

// Fecha a partida do jogador: stats, passe e penalidade de RP (spec §6.4)
function fecharPartida(j) {
  if (!j || !j.emPartida) return;
  j.emPartida = false;
  const conta = j.conta ? estado.contas[j.conta] : null;
  if (!conta) return;
  const duracao = agoraMs() - Number(j.entrouEm || agoraMs());
  if (duracao < CREDITO.minimoPartida) return;
  conta.stats.p = limitar(conta.stats.p, 0, 10000000, 0) + 1;
  conta.passPts = limitar(conta.passPts + 1, 0, 1000000, 0);   // +1 passe por partida
  const mortes = Number(j.est.mortes || 0);
  const abates = Number(j.abatesCreditados || 0);
  if (j.ranked && conta.migracao.rankedElegivel !== false && mortes >= CREDITO.mortesPenalidade && abates === 0) {
    conta.rk = limitar(conta.rk - CREDITO.rpPenalidade, 0, 100000, 0);
  }
  auditar('partida_online', conta, { duracao, mortes, abates, valor: 0, motivo: 'saída da partida' });
  agendarSalvar();
}

// Confirma o consumo do loadout só depois que o cliente deu sinal de vida (join transacional)
function confirmarConsumo(j) {
  if (!j || !j.pendente) return;
  const { conta, loadout } = j.pendente;
  j.pendente = null;
  if (!conta) return;
  conta.loadout = loadout;
  agendarSalvar();
}

// Planeja o loadout da partida sem mexer na conta: só é consumido quando o bemvindo chega de verdade
function planejarLoadoutDaConta(conta) {
  const inv = { k: 0, p: 0, g: 0, f: 0, d: 0, a: 0 };
  const lo = {};
  const loadout = Object.assign({}, conta.loadout);
  for (const [item, slot] of Object.entries(SLOT_LOADOUT)) {
    const tem = Number(loadout[item] || 0);
    const usa = Math.min(tem, LIMITES[slot]);
    if (!usa) continue;
    inv[slot] = usa;
    lo[item] = usa;
    loadout[item] = tem - usa;
    if (!loadout[item]) delete loadout[item];
  }
  let municao = null;
  const caixas = Number(loadout.municao || 0);
  if (caixas) {
    const arma = 'pistola';
    const porCaixa = Math.max(1, Math.ceil(TABELA_ARMAS[arma].reserva / 2));
    const cabem = Math.max(1, Math.ceil(TABELA_ARMAS[arma].reserva / porCaixa));
    const usadas = Math.min(caixas, cabem);
    delete loadout.municao;
    if (caixas > usadas) loadout.municao = caixas - usadas;
    municao = { caixas: usadas, arma };
  }
  return { inv, lo, municao, loadout };
}

// ----- solo: relato de partida com teto diário (spec §6.4) -----

function creditarSolo(conta, m) {
  const t = agoraMs();
  const ab = conta.antiAbuso;
  const desde = t - Number(ab.ultimoRelatoSolo || 0);
  if (desde < CREDITO.solo.intervalo) {
    return { erro: 'PARTIDA_RECENTE', espera: Math.ceil((CREDITO.solo.intervalo - desde) / 1000) };
  }
  const dia = Math.floor(t / 86400000);            // dia UTC, previsível e estável
  if (Number(ab.diaSolo) !== dia) { ab.diaSolo = dia; ab.moedasSoloDia = 0; }
  const abates = limitar(m.kills, 0, CREDITO.solo.maxAbates, 0);
  const venceu = m.venceu === true;
  const bruto = abates * CREDITO.solo.moedasPorAbate + (venceu ? CREDITO.solo.vitoria : 0);
  const sobra = Math.max(0, CREDITO.solo.tetoDia - Number(ab.moedasSoloDia || 0));
  const premio = Math.min(bruto, sobra);
  ab.moedasSoloDia = Number(ab.moedasSoloDia || 0) + premio;
  ab.ultimoRelatoSolo = t;
  conta.moedas = limitar(conta.moedas + premio, 0, TETO_MOEDAS, 0);
  conta.stats.p = limitar(conta.stats.p, 0, 10000000, 0) + 1;
  if (venceu) conta.stats.v = limitar(conta.stats.v + 1, 0, 10000000, 0);
  conta.stats.a = limitar(conta.stats.a, 0, 100000000, 0) + abates;
  const passe = 1 + abates;
  conta.passPts = limitar(conta.passPts + passe, 0, 1000000, 0);
  agendarSalvar();
  auditar('partida_solo', conta, { abates, venceu, valor: premio, bruto, motivo: premio < bruto ? 'teto diário do solo' : 'solo' });
  return {
    premio: { tipo: 'solo', moedas: premio, passe, bruto, tetoHoje: CREDITO.solo.tetoDia,
              restanteHoje: Math.max(0, CREDITO.solo.tetoDia - ab.moedasSoloDia),
              motivo: premio < bruto ? 'teto diário do solo atingido' : (venceu ? 'vitória no solo' : 'partida solo') }
  };
}


// ===== AUDITORIA, DIAGNÓSTICO E BACKUP (F3) =====
// Auditoria append-only: uma linha JSON por evento que mexe com economia ou progressão.
const ARQ_AUDITORIA = path.join(DADOS, 'auditoria.log');
const ARQ_ERROS = path.join(DADOS, 'erros.log');
const DIR_BACKUPS = path.join(DADOS, 'backups');
const TETO_AUDITORIA = 4 * 1024 * 1024;
const MAX_BACKUPS = 10;
const INTERVALO_BACKUP = 15 * 60 * 1000;

const errosRecentes = [];
let ultimoFlush = null;
let ultimoBackup = null;
let diagnosticos = [];

function registrarErro(msg) {
  const e = { t: agoraMs(), msg: String(msg).slice(0, 300) };
  errosRecentes.push(e);
  while (errosRecentes.length > 20) errosRecentes.shift();
  try { fs.appendFileSync(ARQ_ERROS, JSON.stringify(e) + '\n'); } catch (x) {}
  console.error('[erro] ' + e.msg);
}

// `conta` pode ser o objeto da conta ou só o id
function auditar(tipo, conta, extra) {
  const id = conta && typeof conta === 'object' ? conta.id : conta;
  const nick = conta && typeof conta === 'object' ? conta.nick : undefined;
  const linha = Object.assign({ t: agoraMs(), tipo, conta: id || null }, nick ? { nick } : {}, extra || {});
  try {
    fs.mkdirSync(DADOS, { recursive: true });
    if (fs.existsSync(ARQ_AUDITORIA) && fs.statSync(ARQ_AUDITORIA).size > TETO_AUDITORIA) {
      try { fs.renameSync(ARQ_AUDITORIA, ARQ_AUDITORIA + '.1'); } catch (e) {}
    }
    fs.appendFileSync(ARQ_AUDITORIA, JSON.stringify(linha) + '\n');
  } catch (e) {
    registrarErro('não consegui escrever a auditoria: ' + e.message);
  }
}

function tamanho(arq) {
  try { return fs.statSync(arq).size; } catch (e) { return 0; }
}

// ----- invariantes (§5.4): só aponta o problema, nunca corrige sozinho -----

function verificarInvariantes(contas, nomes, sessoes) {
  const achados = [];
  const marcar = (conta, campo, problema, valor) => achados.push({
    conta: conta && conta.id ? conta.id : null, nick: conta && conta.nick ? conta.nick : null, campo, problema, valor
  });
  const vistos = new Map();
  for (const [id, c] of Object.entries(contas || {})) {
    if (!c || typeof c !== 'object') { achados.push({ conta: id, campo: 'conta', problema: 'registro inválido' }); continue; }
    if (typeof c.moedas !== 'number' || !Number.isFinite(c.moedas)) marcar(c, 'moedas', 'não é número', c.moedas);
    else if (c.moedas < 0) marcar(c, 'moedas', 'saldo negativo', c.moedas);
    else if (c.moedas > TETO_MOEDAS) marcar(c, 'moedas', 'acima do teto', c.moedas);
    if (c.seq !== undefined && (!Number.isInteger(c.seq) || c.seq < 0)) marcar(c, 'seq', 'seq inválido', c.seq);
    if (!Array.isArray(c.skins)) marcar(c, 'skins', 'não é lista', c.skins);
    else {
      for (const s of c.skins) if (!CONTEUDO.skins.some(x => x.nome === s)) marcar(c, 'skins', 'skin fora do catálogo', s);
      if (c.skin && !c.skins.includes(c.skin)) marcar(c, 'skin', 'equipada sem possuir', c.skin);
    }
    if (c.loadout && typeof c.loadout === 'object') {
      for (const [k, v] of Object.entries(c.loadout)) {
        if (!ITENS_LOADOUT.includes(k)) marcar(c, 'loadout', 'item fora do catálogo', k);
        else if (!Number.isInteger(v) || v < 0 || v > TETO_LOADOUT) marcar(c, 'loadout.' + k, 'quantidade fora do limite', v);
      }
    } else marcar(c, 'loadout', 'não é objeto', c.loadout);
    const st = c.stats || {};
    if (!Number.isInteger(st.p) || st.p < 0) marcar(c, 'stats.p', 'partidas inválidas', st.p);
    if (!Number.isInteger(st.a) || st.a < 0) marcar(c, 'stats.a', 'abates inválidos', st.a);
    if (Number(st.v) > Number(st.p)) marcar(c, 'stats.v', 'vitórias acima das partidas', { v: st.v, p: st.p });
    if (Number(c.passPts) < 0) marcar(c, 'passPts', 'pontos negativos', c.passPts);
    if (Number(c.rk) < 0 || Number(c.rk) > 100000) marcar(c, 'rk', 'RP fora do intervalo', c.rk);
    if (c.nickNorm) {
      if (vistos.has(c.nickNorm)) marcar(c, 'nickNorm', 'nick duplicado', { com: vistos.get(c.nickNorm) });
      else vistos.set(c.nickNorm, id);
      if (nomes && nomes[c.nickNorm] && nomes[c.nickNorm] !== id) marcar(c, 'nomes', 'índice de nick aponta para outra conta', nomes[c.nickNorm]);
    } else marcar(c, 'nickNorm', 'sem nick normalizado');
  }
  for (const [norm, id] of Object.entries(nomes || {})) {
    if (!contas || !contas[id]) achados.push({ conta: id, campo: 'nomes', problema: 'índice aponta para conta inexistente', valor: norm });
  }
  for (const [hash, s] of Object.entries(sessoes || {})) {
    if (!contas || !contas[s.id]) achados.push({ conta: s.id, campo: 'sessoes', problema: 'sessão de conta inexistente', valor: hash.slice(0, 8) + '…' });
    else if (Number(s.visto) > agoraMs() + 60000) achados.push({ conta: s.id, campo: 'sessoes', problema: 'sessão com data no futuro', valor: s.visto });
  }
  return achados;
}

function diagnosticarAgora() {
  const achados = verificarInvariantes(estado.contas, estado.nomes, estado.sessoes);
  return {
    ok: achados.length === 0,
    verificadasEm: agoraMs(),
    contas: Object.keys(estado.contas).length,
    sessoes: Object.keys(estado.sessoes).length,
    violacoes: achados.slice(0, 200),
    totalViolacoes: achados.length
  };
}

// ----- backups rotativos -----

function rotacionarBackups() {
  let arqs = [];
  try { arqs = fs.readdirSync(DIR_BACKUPS).filter(f => /^estado-.*\.json$/.test(f)).sort(); }
  catch (e) { return; }
  while (arqs.length > MAX_BACKUPS) {
    const velho = arqs.shift();
    try { fs.unlinkSync(path.join(DIR_BACKUPS, velho)); } catch (e) {}
  }
}

function backupAgora(motivo) {
  try {
    fs.mkdirSync(DIR_BACKUPS, { recursive: true });
    if (!fs.existsSync(ARQ_ESTADO)) salvarEstado();
    if (!fs.existsSync(ARQ_ESTADO)) return null;
    const carimbo = new Date(agoraMs()).toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const destino = path.join(DIR_BACKUPS, 'estado-' + carimbo + '.json');
    fs.copyFileSync(ARQ_ESTADO, destino);
    rotacionarBackups();
    ultimoBackup = { quando: agoraMs(), arquivo: destino, motivo: motivo || 'manual' };
    console.log('[backup] ' + destino + ' (' + motivo + ')');
    return destino;
  } catch (e) {
    registrarErro('backup falhou: ' + e.message);
    return null;
  }
}

function listarBackups() {
  try {
    return fs.readdirSync(DIR_BACKUPS)
      .filter(f => /^estado-.*\.json$/.test(f))
      .sort()
      .map(f => ({ arquivo: f, bytes: tamanho(path.join(DIR_BACKUPS, f)) }));
  } catch (e) { return []; }
}

// ----- sinal de vida -----

function saudeServidor() {
  return {
    ok: true,
    versao: VERSAO_ESTADO,
    contas: Object.keys(estado.contas).length,
    sessoes: Object.keys(estado.sessoes).length,
    online: jogadores.size,
    tempo: Math.round((agoraMs() - inicioServidor) / 1000),
    arquivo: { bytes: tamanho(ARQ_ESTADO), gravadoEm: ultimoFlush },
    auditoria: { bytes: tamanho(ARQ_AUDITORIA), linhas: contarLinhas(ARQ_AUDITORIA) },
    backups: listarBackups().length,
    ultimoBackup,
    errosRecentes: errosRecentes.slice(-5),
    violacoes: diagnosticos.length
  };
}

function contarLinhas(arq) {
  try {
    const txt = fs.readFileSync(arq, 'utf8');
    let n = 0;
    for (let i = 0; i < txt.length; i++) if (txt.charCodeAt(i) === 10) n++;
    return n;
  } catch (e) { return 0; }
}

// ----- perfil e respostas -----

function perfilDe(c) {
  return {
    id: c.id, nick: c.nick, seq: c.seq, moedas: c.moedas, skins: c.skins, skin: c.skin, wskin: c.wskin,
    loadout: c.loadout, visual: c.visual, stats: c.stats, rk: c.rk, passPts: c.passPts,
    conq: c.conq, hsT: c.hsT, bausT: c.bausT, missoes: c.missoes, cla: c.cla,
    temporada: c.temporada, migracao: c.migracao, criado: c.criado
  };
}

function erro(sock, codigo, detalhe) {
  const msg = { t: 'erro', codigo };
  if (detalhe) msg.detalhe = String(detalhe).slice(0, 120);
  enviar(sock, msg);
  return true;
}

function contaOk(sock, conta, token) {
  enviar(sock, { t: 'contaOk', token, perfil: perfilDe(conta), conteudo: CONTEUDO });
  return true;
}

function contaDaCtx(ctx) {
  if (!ctx || !ctx.conta) return null;
  // a sessão pode ter sido revogada por outro socket (sair/trocar de conta): sem ela, o socket perde o direito
  if (ctx.hashSessao && !estado.sessoes[ctx.hashSessao]) {
    ctx.conta = null;
    ctx.hashSessao = null;
    return null;
  }
  return estado.contas[ctx.conta] || null;
}

function exigirConta(ctx, sock) {
  const c = contaDaCtx(ctx);
  if (!c) { erro(sock, 'SEM_SESSAO'); return null; }
  return c;
}

// seq é por conta (não por socket): reenviar o mesmo pedido nunca credita de novo.
function consumirSeq(conta, seq) {
  if (!Number.isInteger(seq) || seq < 1) return false;
  if (seq <= (conta.seq || 0)) return false;
  conta.seq = seq;
  agendarSalvar();
  return true;
}

// ----- loadout aplicado na partida (§6.3) -----

const SLOT_LOADOUT = { kit:'k', parede:'p', granada:'g', flash:'f', drone:'d' };

// ----- protocolo de conta -----

function validarVisual(campo, valor) {
  if (campo === 'cores') {
    if (!valor || typeof valor !== 'object') return { ok: false };
    if (!RE_HEX.test(valor.c1) || !RE_HEX.test(valor.c2)) return { ok: false };
    return { ok: true, valor: { c1: valor.c1, c2: valor.c2 } };
  }
  if (campo === 'foto') {
    if (valor === null || valor === '') return { ok: true, valor: null };
    const foto = sanearFoto(valor);
    return foto ? { ok: true, valor: foto } : { ok: false };
  }
  // modelo/cabelo/genero/oculos/bone/mochila vêm do catálogo replicado do cliente 3D
  const catalogo = CONTEUDO.visual[campo];
  if (!Array.isArray(catalogo)) return { ok: false };
  if (typeof valor !== 'string' || !catalogo.includes(valor)) return { ok: false };
  return { ok: true, valor };
}

function aplicarMigracao(conta, dados) {
  const d = dados && typeof dados === 'object' ? dados : {};
  conta.moedas = limitar(d.moedas, 0, TETO_MIGRACAO.moedas, 0);
  if (Array.isArray(d.skins)) {
    const skins = d.skins.filter(s => CONTEUDO.skins.some(x => x.nome === s));
    conta.skins = [...new Set(skins)];
    if (!conta.skins.length) conta.skins = ['RAIO', 'FÚRIA'];
    conta.skin = conta.skins.includes(d.skin) ? d.skin : conta.skins[0];
  }
  if (d.loadout && typeof d.loadout === 'object') {
    const lo = {};
    for (const k of ITENS_LOADOUT) {
      const v = limitar(d.loadout[k], 0, TETO_LOADOUT, 0);
      if (v) lo[k] = v;
    }
    conta.loadout = lo;
  }
  const st = d.stats && typeof d.stats === 'object' ? d.stats : {};
  conta.stats.p = limitar(st.p, 0, TETO_MIGRACAO.partidas, 0);
  conta.stats.a = limitar(st.a, 0, TETO_MIGRACAO.abates, 0);
  conta.stats.v = limitar(st.v, 0, conta.stats.p, 0);
  conta.passPts = limitar(d.passPts, 0, TETO_MIGRACAO.passPts, 0);
  if (Array.isArray(d.conq)) conta.conq = [...new Set(d.conq.filter(x => CONTEUDO.conquistas.some(a => a.id === x)))];
  conta.hsT = limitar(d.hsT, 0, TETO_MIGRACAO.contadores, 0);
  conta.bausT = limitar(d.bausT, 0, TETO_MIGRACAO.contadores, 0);
  const foto = sanearFoto(d.foto);
  if (foto) conta.visual.foto = foto;
  conta.rk = 0;
  conta.lk = { wk: 0, k: 0 };
  conta.migracao = { local: true, quando: agoraMs(), rankedElegivel: false, origem: 'local' };
  return conta;
}

function processarConta(m, ctx, sock) {
  if (!m || typeof m.t !== 'string') return false;
  switch (m.t) {
    case 'ola':
      enviar(sock, { t: 'ola', v: 2, contas: true });
      return true;

    case 'criar': {
      if (falhasNaJanela(cadastrosIp, ctx.ip, LIMITE_CADASTRO_IP.janela) >= LIMITE_CADASTRO_IP.max) {
        return erro(sock, 'RATE_LIMITE', 'limite de cadastros por hora');
      }
      const nick = typeof m.nick === 'string' ? m.nick.trim() : '';
      const senha = typeof m.senha === 'string' ? m.senha : '';
      if (!RE_NICK.test(nick)) return erro(sock, 'NICK_INVALIDO', '2 a 14 caracteres: letras, números, _ . -');
      if (senha.length < 4) return erro(sock, 'SENHA_CURTA', 'mínimo 4 caracteres');
      if (senha.length > 32) return erro(sock, 'SENHA_INVALIDA', 'máximo 32 caracteres');
      const norm = normalizarNick(nick);
      if (estado.nomes[norm]) return erro(sock, 'NICK_OCUPADO');
      registrarFalha(cadastrosIp, ctx.ip, LIMITE_CADASTRO_IP.janela);
      const conta = contaPadrao(nick, idConta());
      conta.senha = hashSenha(senha);
      estado.contas[conta.id] = conta;
      estado.nomes[norm] = conta.id;
      const token = criarSessao(conta, ctx.ip);
      ctx.conta = conta.id;
      ctx.hashSessao = sha256(token);
      console.log('[conta] criada ' + conta.id + ' (' + conta.nick + ')');
      auditar('conta_criada', conta, { ip: ctx.ip });
      return contaOk(sock, conta, token);
    }

    case 'entrar': {
      if (falhasNaJanela(falhasIp, ctx.ip, LIMITE_LOGIN_IP.janela) >= LIMITE_LOGIN_IP.max) {
        return erro(sock, 'RATE_LIMITE', 'muitas tentativas — espere 10 min');
      }
      const nick = typeof m.nick === 'string' ? m.nick.trim() : '';
      const senha = typeof m.senha === 'string' ? m.senha : '';
      if (!RE_NICK.test(nick) || !senha) {
        registrarFalha(falhasIp, ctx.ip, LIMITE_LOGIN_IP.janela);
        return erro(sock, 'CREDENCIAIS');
      }
      const norm = normalizarNick(nick);
      if (falhasNaJanela(falhasNick, norm, LIMITE_LOGIN_NICK.janela) >= LIMITE_LOGIN_NICK.max) {
        return erro(sock, 'RATE_LIMITE', 'muitas tentativas nesta conta');
      }
      const id = estado.nomes[norm];
      const conta = id ? estado.contas[id] : null;
      if (!conta || !confereSenha(senha, conta.senha)) {
        registrarFalha(falhasIp, ctx.ip, LIMITE_LOGIN_IP.janela);
        registrarFalha(falhasNick, norm, LIMITE_LOGIN_NICK.janela);
        console.log('[conta] login recusado para "' + nick + '" de ' + ctx.ip);
        auditar('login_falhou', null, { nick, ip: ctx.ip });
        return erro(sock, 'CREDENCIAIS');
      }
      const token = criarSessao(conta, ctx.ip);
      ctx.conta = conta.id;
      ctx.hashSessao = sha256(token);
      console.log('[conta] ' + conta.nick + ' entrou de ' + ctx.ip);
      auditar('login', conta, { ip: ctx.ip });
      return contaOk(sock, conta, token);
    }

    case 'sessao': {
      const r = sessaoPorToken(m.token);
      if (!r) return erro(sock, 'SESSAO_INVALIDA');
      ctx.conta = r.conta.id;
      ctx.hashSessao = r.hash;
      return contaOk(sock, r.conta, m.token);
    }

    case 'sair': {
      const hash = ctx.hashSessao || (typeof m.token === 'string' ? sha256(m.token) : null);
      if (hash && estado.sessoes[hash]) { delete estado.sessoes[hash]; agendarSalvar(); }
      ctx.conta = null;
      ctx.hashSessao = null;
      enviar(sock, { t: 'contaSaiu' });
      return true;
    }

    case 'perfil': {
      const c = exigirConta(ctx, sock);
      if (!c) return true;
      enviar(sock, Object.assign({ t: 'perfil' }, perfilDe(c)));
      return true;
    }

    case 'loja': {
      const c = exigirConta(ctx, sock);
      if (!c) return true;
      if (!consumirSeq(c, m.seq)) return erro(sock, 'SEQ_ANTIGO');
      const skin = CONTEUDO.skins.find(s => s.nome === m.id);
      if (!skin) return erro(sock, 'ITEM_DESCONHECIDO');
      if (m.acao === 'comprar') {
        if (c.skins.includes(skin.nome)) return erro(sock, 'JA_TEM');
        if (c.moedas < skin.preco) return erro(sock, 'MOEDAS_INSUFICIENTES');
        c.moedas -= skin.preco;
        c.skins.push(skin.nome);
        c.skin = skin.nome;
        agendarSalvar();
        console.log('[econ] ' + c.id + ' comprou ' + skin.nome + ' ' + (c.moedas + skin.preco) + '→' + c.moedas);
        auditar('compra_skin', c, { item: skin.nome, valor: -skin.preco, moedas: c.moedas, motivo: 'loja' });
        enviar(sock, Object.assign({ t: 'perfil' }, perfilDe(c)));
        return true;
      }
      if (m.acao === 'equipar') {
        if (!c.skins.includes(skin.nome)) return erro(sock, 'ITEM_DESCONHECIDO');
        c.skin = skin.nome;
        auditar('equipar_skin', c, { item: skin.nome, motivo: 'loja' });
        agendarSalvar();
        enviar(sock, Object.assign({ t: 'perfil' }, perfilDe(c)));
        return true;
      }
      return erro(sock, 'ITEM_DESCONHECIDO');
    }

    case 'loadout': {
      const c = exigirConta(ctx, sock);
      if (!c) return true;
      if (!consumirSeq(c, m.seq)) return erro(sock, 'SEQ_ANTIGO');
      const item = CONTEUDO.loadout.find(i => i.item === m.item);
      if (!item) return erro(sock, 'ITEM_DESCONHECIDO');
      if (m.acao !== 'comprar') return erro(sock, 'ITEM_DESCONHECIDO');
      const tem = c.loadout[item.item] || 0;
      if (tem >= TETO_LOADOUT) return erro(sock, 'LIMITE_LOADOUT', 'máximo de ' + TETO_LOADOUT + ' por item');
      if (c.moedas < item.preco) return erro(sock, 'MOEDAS_INSUFICIENTES');
      c.moedas -= item.preco;
      c.loadout[item.item] = tem + 1;
      agendarSalvar();
      console.log('[econ] ' + c.id + ' comprou loadout ' + item.item + ' (' + tem + '→' + (tem + 1) + ')');
      auditar('compra_loadout', c, { item: item.item, valor: -item.preco, quantidade: tem + 1, moedas: c.moedas });
      enviar(sock, Object.assign({ t: 'perfil' }, perfilDe(c)));
      return true;
    }

    case 'visual': {
      const c = exigirConta(ctx, sock);
      if (!c) return true;
      if (!consumirSeq(c, m.seq)) return erro(sock, 'SEQ_ANTIGO');
      if (!CAMPOS_VISUAL.includes(m.campo)) return erro(sock, 'ITEM_DESCONHECIDO');
      const v = validarVisual(m.campo, m.valor);
      if (!v.ok) return erro(sock, 'ITEM_DESCONHECIDO', 'valor fora do catálogo');
      c.visual[m.campo] = v.valor;
      auditar('visual', c, { campo: m.campo, valor: m.campo === 'foto' ? (v.valor ? String(v.valor).length + ' bytes' : null) : v.valor });
      agendarSalvar();
      enviar(sock, Object.assign({ t: 'perfil' }, perfilDe(c)));
      return true;
    }

    case 'passe': {
      const c = exigirConta(ctx, sock);
      if (!c) return true;
      if (!consumirSeq(c, m.seq)) return erro(sock, 'SEQ_ANTIGO');
      const tier = CONTEUDO.passe.find(t => t.tier === Number(m.tier));
      if (!tier) return erro(sock, 'ITEM_DESCONHECIDO');
      if (m.acao !== 'equipar') return erro(sock, 'ITEM_DESCONHECIDO');
      if (c.passPts < tier.pts) return erro(sock, 'PASSE_BLOQUEADO', 'precisa de ' + tier.pts + ' pontos');
      if (tier.tipo === 'roupa') c.visual.cores = { c1: tier.c1, c2: tier.c2 };
      else c.wskin = c.wskin === tier.cor ? null : tier.cor;
      auditar('passe_equipar', c, { tier: tier.tier, item: tier.nome });
      agendarSalvar();
      enviar(sock, Object.assign({ t: 'perfil' }, perfilDe(c)));
      return true;
    }

    case 'partida': {
      const c = exigirConta(ctx, sock);
      if (!c) return true;
      if (!consumirSeq(c, m.seq)) return erro(sock, 'SEQ_ANTIGO');
      if (m.tipo !== 'solo') return erro(sock, 'ITEM_DESCONHECIDO', 'tipo de partida desconhecido');
      const r = creditarSolo(c, m);
      if (r.erro) return erro(sock, r.erro, 'faltam ' + r.espera + 's');
      enviar(sock, Object.assign({ t: 'perfil' }, perfilDe(c), { premio: r.premio }));
      return true;
    }

    case 'migrar': {
      const c = exigirConta(ctx, sock);
      if (!c) return true;
      if (c.migracao.local) return erro(sock, 'MIGRACAO_USADA');
      if (agoraMs() - c.criado > 24 * 60 * 60 * 1000 || c.stats.p >= 3) return erro(sock, 'MIGRACAO_TARDIA');
      aplicarMigracao(c, m.dados);
      agendarSalvar();
      console.log('[conta] ' + c.id + ' importou progresso local (' + c.moedas + ' moedas, rk zerado)');
      auditar('migracao', c, { valor: c.moedas, stats: c.stats, passPts: c.passPts, motivo: 'progresso local' });
      enviar(sock, Object.assign({ t: 'perfil' }, perfilDe(c)));
      return true;
    }
  }
  return false;
}

carregarEstado();

const jogadores = new Map();
let proxId = 1, proxLoot = 1;
const zone = { x: WORLD.w/2, y: WORLD.h/2, r: 1500, timer: 600, shrinking: false };
const loot = [];

function spawnLivre() {
  let x, y, t = 0;
  do {
    x = 60 + Math.random()*(WORLD.w-120);
    y = 60 + Math.random()*(WORLD.h-120);
    t++;
  } while (t < 80 && (OBST.some(o => x>o[0]-20 && x<o[0]+o[2]+20 && y>o[1]-20 && y<o[1]+o[3]+20) || Math.hypot(x-zone.x, y-zone.y) > zone.r*0.85));
  return { x: Math.round(x), y: Math.round(y) };
}
function novoLoot() {
  const r = Math.random();
  // itens de loadout vendidos na loja não nascem de graça: o mapa dá arma e armadura
  const it = { i: proxLoot++, tipo: r<0.68 ? 'arma' : 'armadura', x: 0, y: 0 };
  if (it.tipo === 'arma') it.wkey = WKEYS[(Math.random()*WKEYS.length)|0];
  const p = spawnLivre();
  it.x = p.x; it.y = p.y;
  return it;
}
for (let i = 0; i < 20; i++) loot.push(novoLoot());

function aceitar(chave) {
  return crypto.createHash('sha1').update(chave + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
}
function codificar(str) {
  const b = Buffer.from(str), len = b.length;
  let head;
  if (len < 126) head = Buffer.from([0x81, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0]=0x81; head[1]=126; head.writeUInt16BE(len,2); }
  else { head = Buffer.alloc(10); head[0]=0x81; head[1]=127; head.writeBigUInt64BE(BigInt(len),2); }
  return Buffer.concat([head, b]);
}
function pong(payload) {
  const len = payload.length;
  let head;
  if (len < 126) head = Buffer.from([0x8A, len]);
  else { head = Buffer.alloc(4); head[0]=0x8A; head[1]=126; head.writeUInt16BE(len,2); }
  return Buffer.concat([head, payload]);
}
function lerFrame(buf) {
  if (buf.length < 2) return null;
  const op = buf[0] & 0x0f;
  let len = buf[1] & 0x7f, off = 2;
  if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); off = 4; }
  else if (len === 127) { if (buf.length < 10) return null; len = Number(buf.readBigUInt64BE(2)); off = 10; }
  const mascarado = !!(buf[1] & 0x80);
  const iniMask = off;
  off += mascarado ? 4 : 0;
  if (buf.length < off + len) return null;
  let payload = buf.subarray(off, off + len);
  if (mascarado) {
    const mask = buf.subarray(iniMask, iniMask + 4);
    const out = Buffer.alloc(len);
    for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i & 3];
    payload = out;
  }
  return { op, payload, total: off + len };
}

function enviar(ws, obj) {
  try { if (!ws || ws.destroyed) return false; ws.write(codificar(JSON.stringify(obj))); return true; }
  catch (e) { return false; }
}
function broadcast(obj, excetoId) {
  const s = codificar(JSON.stringify(obj));
  for (const [id, j] of jogadores) {
    if (id === excetoId) continue;
    try { j.ws.write(s) } catch (e) {}
  }
}

function processarJoin(m, sock, ctx) {
  const id = proxId++;
  const p = spawnLivre();
  // Com sessão: nick, arsenal e inventário vêm da conta (§6.3). Sem sessão: visitante, como hoje.
  const conta = contaDaCtx(ctx);
  let nick, lo, armas, inv, municao = null, pendente = null;
  if (conta) {
    nick = conta.nick;
    // join transacional: nada sai da conta até o cliente confirmar que recebeu o bemvindo
    const planejado = planejarLoadoutDaConta(conta);
    inv = planejado.inv;
    lo = planejado.lo;
    municao = planejado.municao;
    pendente = { conta, loadout: planejado.loadout };
    armas = ['pistola'];
    console.log('[+] ' + nick + ' entrou com conta ' + conta.id + ' (inv ' + JSON.stringify(inv) + ')');
  } else {
    nick = String(m.nick || 'Jogador').slice(0, 14);
    lo = sanearLoadout(m.lo);
    armas = sanearArmas(m.armas);
    inv = sanearInv({});
  }
  jogadores.set(id, {
    ws: sock, nick, lo, conta: conta ? conta.id : null, invAplicado: inv,
    emPartida: true, entrouEm: agoraMs(), ranked: false, pendente, abatesCreditados: 0,
    est: { x: p.x, y: p.y, ang: 0, hp: 100, ag: inteiro(m.ag, 1), arma: armas[0],
           armas, slot: 0, inv, abates: 0, mortes: 0 }
  });
  const eu = jogadores.get(id);
  eu.ranked = m.ranked === true && !!conta;   // ranqueada só para quem tem conta
  broadcast({ t:'entrou', id, nick: eu.nick, x: p.x, y: p.y, hp: 100, ag: eu.est.ag,
              armas: eu.est.armas, slot: eu.est.slot, inv: eu.est.inv, lo: eu.lo }, id);
  const lista = [...jogadores].filter(([oid]) => oid !== id)
    .map(([oid, o]) => ({ id: oid, nick: o.nick, x: o.est.x, y: o.est.y, hp: o.est.hp, ag: o.est.ag,
                          armas: o.est.armas, slot: o.est.slot, inv: o.est.inv, lo: o.lo }));
  const entregue = enviar(sock, { t:'bemvindo', v: 2, id, nick, convidado: !conta, conta: conta ? conta.id : null,
                 municao, lo, inv, eu: { x: p.x, y: p.y }, jogadores: lista, zona: zone, loot });
  if (!entregue && jogadores.has(id)) jogadores.get(id).pendente = null; // não entregou: o loadout fica com o jogador
  console.log(`[+] ${jogadores.get(id).nick} entrou (${jogadores.size} online)`);
  return id;
}
function processar(m, id) {
  const j = jogadores.get(id);
  if (!j) return;
  if (m.t === 'estado') {
    j.est.x = m.x; j.est.y = m.y; j.est.ang = m.ang; j.est.hp = m.hp;
    if (WKEYS.includes(m.arma)) j.est.arma = m.arma;
    broadcast({ t:'estado', id, x: m.x, y: m.y, ang: m.ang, hp: m.hp, arma: j.est.arma }, id);
  } else if (m.t === 'agachar') {
    // estado que muda pouco: anunciado só quando troca, não a cada tick
    j.est.ag = inteiro(m.ag, 1);
    broadcast({ t:'agachar', id, ag: j.est.ag }, id);
  } else if (m.t === 'inv') {
    const novo = sanearInv(m);
    // conta: o inventário só diminui durante a partida (sem inventário infinito na conta)
    if (j.conta) for (const k of ['k', 'p', 'g', 'f', 'd']) novo[k] = Math.min(novo[k], j.invAplicado[k]);
    j.est.inv = novo;
    broadcast({ t:'inv', id, ...j.est.inv }, id);
  } else if (m.t === 'arsenal') {
    j.est.armas = sanearArmas(m.armas);
    j.est.slot = inteiro(m.slot, j.est.armas.length - 1);
    j.est.arma = j.est.armas[j.est.slot];
    broadcast({ t:'arsenal', id, armas: j.est.armas, slot: j.est.slot }, id);
  } else if (m.t === 'nade') {
    const tipo = m.tipo === 'flash' ? 'flash' : 'frag';
    if (!Number.isFinite(Number(m.x)) || !Number.isFinite(Number(m.y))) return;
    broadcast({ t:'nade', id, tipo, x: Math.round(Number(m.x)), y: Math.round(Number(m.y)),
                vx: +Number(m.vx || 0).toFixed(2), vy: +Number(m.vy || 0).toFixed(2) }, id);
  } else if (m.t === 'tiro') {
    // repassa só arma que existe na tabela, com a posição saneada
    const arma = WKEYS.includes(m.arma) ? m.arma : j.est.arma;
    if (!Number.isFinite(Number(m.x)) || !Number.isFinite(Number(m.y)) || !Number.isFinite(Number(m.ang))) return;
    broadcast({ t:'tiro', id, x: Math.round(Number(m.x)), y: Math.round(Number(m.y)), ang: +Number(m.ang).toFixed(2), arma }, id);
  } else if (m.t === 'parede') {
    broadcast({ t:'parede', id, wid: m.wid, x: m.x, y: m.y, ang: m.ang }, id);
  } else if (m.t === 'paredeFim') {
    broadcast({ t:'paredeFim', wid: m.wid });
  } else if (m.t === 'pegou') {
    const i = loot.findIndex(l => l.i === m.i);
    if (i >= 0) {
      loot.splice(i, 1);
      broadcast({ t:'loot', itens: loot });
      setTimeout(() => {
        loot.push(novoLoot());
        broadcast({ t:'loot', itens: loot });
      }, 30000);
    }
  } else if (m.t === 'morri') {
    const matador = (m.assassino != null && jogadores.has(Number(m.assassino))) ? jogadores.get(Number(m.assassino)) : null;
    const nickA = matador ? matador.nick : null;
    // placar: o servidor é a autoridade dos abates/mortes no online
    if (matador && matador !== j) matador.est.abates = (matador.est.abates || 0) + 1;
    j.est.mortes = (j.est.mortes || 0) + 1;
    const jaMorto = Number(j.est.hp) <= 0;
    j.est.hp = 0;
    // crédito de abate (F2): só a primeira morte de cada vida vale, e o servidor decide o valor
    if (!jaMorto && matador && matador !== j) {
      const resumo = creditarAbate(matador, j);
      if (resumo && (resumo.ganho > 0 || resumo.rp > 0)) {
        enviar(matador.ws, { t:'abate', autor: matador.nick, vitima: j.nick, moedas: resumo.moedas,
                             passe: resumo.passe, ganho: resumo.ganho, rp: resumo.rp });
      }
    }
    // a arma da morte vai junto para o kill feed; cliente antigo ignora o campo
    const armaMorte = WKEYS.includes(m.arma) ? m.arma : null;
    broadcast({ t:'morri', id, nick: j.nick, nickA, arma: armaMorte, hs: !!m.hs });
    setTimeout(() => {
      if (!jogadores.has(id)) return;
      const p = spawnLivre();
      j.est.x = p.x; j.est.y = p.y; j.est.ang = 0; j.est.hp = 100; j.est.ag = 0;
      broadcast({ t:'respawn', id, x: p.x, y: p.y });
    }, 5000);
  } else if (m.t === 'chat') {
    const msg = String(m.msg || '').slice(0, 80);
    if (msg) broadcast({ t: 'chat', id, nick: j.nick, msg });
  }
}

const inicioServidor = agoraMs();
const server = http.createServer((req, res) => {
  const rota = req.url.split('?')[0];
  const json = (obj, codigo) => {
    res.writeHead(codigo || 200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify(obj));
  };
  if (req.method === 'GET' && rota === '/api/saude') { json(saudeServidor()); return; }
  if (req.method === 'GET' && rota === '/api/diagnostico') { json(diagnosticarAgora()); return; }
  if (req.method === 'GET' && rota === '/api/backup') {
    const criado = backupAgora('pedido manual');
    json({ ok: !!criado, arquivo: criado, backups: listarBackups() }, criado ? 200 : 500);
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Battlefielders — servidor online rodando ✅\nConecte pelo jogo: lobby > 🌐 JOGAR ONLINE > ws://SEU_IP:' + PORT);
});
server.on('upgrade', (req, sock) => {
  const chave = req.headers['sec-websocket-key'];
  if (!chave) { sock.destroy(); return; }
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + aceitar(chave) + '\r\n\r\n');
  sock.setNoDelay(true);
  let buf = Buffer.alloc(0), id = null;
  const ctx = { sock, conta: null, hashSessao: null,
                ip: String((req.socket && req.socket.remoteAddress) || 'desconhecido').replace(/^::ffff:/, '') };
  const encerrar = () => {
    if (id !== null && jogadores.has(id)) {
      fecharPartida(jogadores.get(id));
      broadcast({ t:'saiu', id, nick: jogadores.get(id).nick });
      console.log(`[-] ${jogadores.get(id).nick} saiu (${jogadores.size - 1} online)`);
      jogadores.delete(id);
    }
    try { sock.destroy() } catch (e) {}
  };
  sock.on('data', d => {
    buf = Buffer.concat([buf, d]);
    if (buf.length > TETO_BUFFER) {
      console.log('[alerta] buffer estourado por ' + ctx.ip + ' — conexão encerrada');
      encerrar();
      return;
    }
    for (;;) {
      const f = lerFrame(buf);
      if (!f) break;
      buf = buf.subarray(f.total);
      if (f.op === 0x8) { encerrar(); return; }
      if (f.op === 0x9) { sock.write(pong(f.payload)); continue; }
      if (f.op !== 0x1) continue;
      if (f.payload.length > TETO_MSG) {
        console.log('[alerta] mensagem de ' + f.payload.length + ' bytes de ' + ctx.ip + ' ignorada');
        continue;
      }
      let m;
      try { m = JSON.parse(f.payload.toString()) } catch (e) { continue; }
      if (id !== null && jogadores.has(id)) confirmarConsumo(jogadores.get(id));
      if (m && m.t === 'join') { if (id === null) id = processarJoin(m, sock, ctx); }
      else if (!processarConta(m, ctx, sock)) processar(m, id);
    }
  });
  sock.on('error', encerrar);
  sock.on('close', encerrar);
});

// zona encolhe em ondas (controlada pelo servidor, sync 1x/segundo)
setInterval(() => {
  if (jogadores.size === 0) return;
  if (zone.shrinking) {
    zone.r -= Math.max(1, zone.r * 0.06);
    if (zone.r < 100) { zone.r = 1500; zone.shrinking = false; zone.timer = 600; }
  } else {
    zone.timer--;
    if (zone.timer <= 0) zone.shrinking = true;
  }
  broadcast({ t:'zona', x: zone.x, y: zone.y, r: Math.round(zone.r), timer: zone.shrinking ? '—' : zone.timer });
}, 1000);

// flush periódico de segurança: se nada mudou, não grava
setInterval(() => { if (sujo) salvarEstado(); }, 60000);

// backup rotativo: um na abertura e outro a cada 15 min (mantém os 10 mais novos)
const relogioBackup = setInterval(() => {
  if (!ultimoBackup || agoraMs() - Number(ultimoBackup.quando || 0) > INTERVALO_BACKUP) backupAgora('automático');
}, INTERVALO_BACKUP);
if (relogioBackup.unref) relogioBackup.unref();

function encerrarSalvando() {
  salvarAgora();
  console.log('💾 dados salvos em ' + ARQ_ESTADO);
  process.exit(0);
}
process.on('uncaughtException', (e) => {
  registrarErro('exceção não tratada: ' + (e && e.stack ? e.stack.split('\n')[0] : e));
  salvarAgora();
  process.exit(1);
});
process.on('SIGINT', encerrarSalvando);
process.on('SIGTERM', encerrarSalvando);
process.on('exit', () => { if (timerSalvar) { clearTimeout(timerSalvar); timerSalvar = null; salvarEstado(); } });

module.exports = { CONTEUDO, normalizarNick, sanearConta };

if (require.main === module) {
  // placar da partida: 2x por segundo, para quem quiser desenhar (o cliente novo
// usa no Tab; o antigo ignora mensagem desconhecida)
setInterval(() => {
  if (jogadores.size === 0) return;
  const lista = [...jogadores].map(([id, j]) => ({
    id, nick: j.nick, a: j.est.abates || 0, d: j.est.mortes || 0,
    hp: Math.max(0, Math.round(Number(j.est.hp) || 0)), vivo: (Number(j.est.hp) || 0) > 0
  }));
  broadcast({ t:'placar', lista });
}, 2000);

server.listen(PORT, () => {
    console.log('🎮 Battlefielders — servidor online na porta ' + PORT);
    console.log('   Amigos entram pelo lobby: 🌐 JOGAR ONLINE > ws://SEU_IP:' + PORT);
    console.log('   Contas em ' + ARQ_ESTADO + ' — saúde em http://localhost:' + PORT + '/api/saude');
  });
}
