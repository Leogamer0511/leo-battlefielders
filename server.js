// Battlefielders — servidor de multiplayer (Node.js puro, sem dependências)
// Uso: node server.js          (porta padrão 8080, altere com PORT=xxxx)
// Amigos conectam pelo jogo: lobby > 🌐 JOGAR ONLINE > ws://SEU_IP:8080
'use strict';
const http = require('http');
const crypto = require('crypto');

const PORT = process.env.PORT || 8080;
const WORLD = { w: 2000, h: 1200 };
const OBST = [[300,220,180,90],[1050,600,90,240],[1650,300,270,75],[600,1050,300,90],[1425,975,90,180],[225,780,90,180],[1875,750,210,90]];
const WKEYS = ['pistola','rifle','smg','escopeta','escopeta2','sniper','m82','minigun'];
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

function enviar(ws, obj) { try { ws.write(codificar(JSON.stringify(obj))) } catch (e) {} }
function broadcast(obj, excetoId) {
  const s = codificar(JSON.stringify(obj));
  for (const [id, j] of jogadores) {
    if (id === excetoId) continue;
    try { j.ws.write(s) } catch (e) {}
  }
}

function processarJoin(m, sock) {
  const id = proxId++;
  const p = spawnLivre();
  const armas = sanearArmas(m.armas);
  jogadores.set(id, {
    ws: sock,
    nick: String(m.nick || 'Jogador').slice(0, 14),
    lo: sanearLoadout(m.lo),
    est: { x: p.x, y: p.y, ang: 0, hp: 100, ag: inteiro(m.ag, 1), arma: armas[0],
           armas, slot: 0, inv: sanearInv({}) }
  });
  const eu = jogadores.get(id);
  broadcast({ t:'entrou', id, nick: eu.nick, x: p.x, y: p.y, hp: 100, ag: eu.est.ag,
              armas: eu.est.armas, slot: eu.est.slot, inv: eu.est.inv, lo: eu.lo }, id);
  const lista = [...jogadores].filter(([oid]) => oid !== id)
    .map(([oid, o]) => ({ id: oid, nick: o.nick, x: o.est.x, y: o.est.y, hp: o.est.hp, ag: o.est.ag,
                          armas: o.est.armas, slot: o.est.slot, inv: o.est.inv, lo: o.lo }));
  enviar(sock, { t:'bemvindo', v: 2, id, eu: { x: p.x, y: p.y }, jogadores: lista, zona: zone, loot });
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
    j.est.inv = sanearInv(m);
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
    broadcast({ t:'tiro', id, x: m.x, y: m.y, ang: m.ang, arma: m.arma }, id);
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
    const nickA = (m.assassino != null && jogadores.has(m.assassino)) ? jogadores.get(m.assassino).nick : null;
    broadcast({ t:'morri', id, nick: j.nick, nickA });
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

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Battlefielders — servidor online rodando ✅\nConecte pelo jogo: lobby > 🌐 JOGAR ONLINE > ws://SEU_IP:' + PORT);
});
server.on('upgrade', (req, sock) => {
  const chave = req.headers['sec-websocket-key'];
  if (!chave) { sock.destroy(); return; }
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + aceitar(chave) + '\r\n\r\n');
  sock.setNoDelay(true);
  let buf = Buffer.alloc(0), id = null;
  const encerrar = () => {
    if (id !== null && jogadores.has(id)) {
      broadcast({ t:'saiu', id, nick: jogadores.get(id).nick });
      console.log(`[-] ${jogadores.get(id).nick} saiu (${jogadores.size - 1} online)`);
      jogadores.delete(id);
    }
    try { sock.destroy() } catch (e) {}
  };
  sock.on('data', d => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      const f = lerFrame(buf);
      if (!f) break;
      buf = buf.subarray(f.total);
      if (f.op === 0x8) { encerrar(); return; }
      if (f.op === 0x9) { sock.write(pong(f.payload)); continue; }
      if (f.op !== 0x1) continue;
      let m;
      try { m = JSON.parse(f.payload.toString()) } catch (e) { continue; }
      if (m.t === 'join') { if (id === null) id = processarJoin(m, sock); }
      else processar(m, id);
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

server.listen(PORT, () => {
  console.log('🎮 Battlefielders — servidor online na porta ' + PORT);
  console.log('   Amigos entram pelo lobby: 🌐 JOGAR ONLINE > ws://SEU_IP:' + PORT);
});
