'use strict';
// F3 — invariantes, auditoria, backup e sinal de vida, de ponta a ponta.
// Uso: node testes/consistencia.js   (sem dependências)
const net = require('net');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const RAIZ = path.resolve(__dirname, '..');
const ok = [], falhou = [];
const esperar = (ms) => new Promise(r => setTimeout(r, ms));
function checar(nome, cond, extra) {
  if (cond) { ok.push(nome); console.log('  ✅ ' + nome); }
  else { falhou.push(nome + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); console.log('  ❌ ' + nome + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}

// ----- cliente WebSocket mínimo -----
function frame(txt) {
  const b = Buffer.from(txt), mask = crypto.randomBytes(4);
  let head;
  if (b.length < 126) head = Buffer.from([0x81, 0x80 | b.length]);
  else { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 0x80 | 126; head.writeUInt16BE(b.length, 2); }
  const corpo = Buffer.alloc(b.length);
  for (let i = 0; i < b.length; i++) corpo[i] = b[i] ^ mask[i & 3];
  return Buffer.concat([head, mask, corpo]);
}
function abrir(porta) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(porta, '127.0.0.1');
    const chave = crypto.randomBytes(16).toString('base64');
    let cru = Buffer.alloc(0), pronto = false;
    const msgs = [];
    const cli = {
      msgs,
      envia: (o) => sock.write(frame(JSON.stringify(o))),
      espera(pred, ms = 5000, rotulo = 'mensagem') {
        const i = msgs.findIndex(pred);
        if (i >= 0) return Promise.resolve(msgs.splice(i, 1)[0]);
        return new Promise((res, rej) => {
          const ini = Date.now();
          const t = setInterval(() => {
            const j = msgs.findIndex(pred);
            if (j >= 0) { clearInterval(t); res(msgs.splice(j, 1)[0]); }
            else if (Date.now() - ini > ms) { clearInterval(t); rej(new Error('timeout esperando ' + rotulo)); }
          }, 30);
        });
      },
      fecha() { try { sock.destroy(); } catch (e) {} }
    };
    sock.on('connect', () => sock.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      'Sec-WebSocket-Key: ' + chave + '\r\nSec-WebSocket-Version: 13\r\n\r\n'));
    sock.on('error', reject);
    sock.on('data', d => {
      cru = Buffer.concat([cru, d]);
      if (!pronto) {
        const f = cru.indexOf('\r\n\r\n');
        if (f < 0) return;
        cru = cru.subarray(f + 4);
        pronto = true;
        resolve(cli);
      }
      for (;;) {
        if (cru.length < 2) return;
        let len = cru[1] & 0x7f, off = 2;
        if (len === 126) { if (cru.length < 4) return; len = cru.readUInt16BE(2); off = 4; }
        if (cru.length < off + len) return;
        const txt = cru.subarray(off, off + len).toString();
        cru = cru.subarray(off + len);
        try { msgs.push(JSON.parse(txt)); } catch (e) {}
      }
    });
  });
}

// ----- infra -----
function portaVaga() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
function subirServidor(dados, porta) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ['server.js'], {
      cwd: RAIZ, env: Object.assign({}, process.env, { DADOS: dados, PORT: String(porta) }), stdio: ['ignore', 'pipe', 'pipe']
    });
    let saida = '';
    const limite = setTimeout(() => reject(new Error('servidor não subiu:\n' + saida)), 10000);
    const ler = (d) => { saida += d.toString(); if (saida.includes('servidor online na porta')) { clearTimeout(limite); resolve({ proc, logs: () => saida }); } };
    proc.stdout.on('data', ler);
    proc.stderr.on('data', ler);
    proc.on('exit', (c) => { if (!saida.includes('servidor online na porta')) { clearTimeout(limite); reject(new Error('servidor morreu (' + c + '):\n' + saida)); } });
  });
}
function get(porta, rota) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: porta, path: rota, timeout: 5000 }, (res) => {
      let corpo = '';
      res.on('data', d => { corpo += d; });
      res.on('end', () => { try { resolve({ status: res.statusCode, corpo: JSON.parse(corpo) }); } catch (e) { reject(new Error('resposta inválida: ' + corpo)); } });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}
const conta_ = (dados) => {
  try { return JSON.parse(fs.readFileSync(path.join(dados, 'estado.json'), 'utf8')); } catch (e) { return null; }
};

(async () => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-f3-'));
  fs.mkdirSync(dados, { recursive: true });
  const porta = await portaVaga();

  // estado "sujo" de propósito: cada linha abaixo é uma invariante de §5.4 quebrada
  const agora = Date.now();
  const hashSessao = 'a'.repeat(64);
  const sujo = {
    versao: 1, criado: agora,
    contas: {
      c_suja0000001: {
        id: 'c_suja0000001', nick: 'SaldoRuim', nickNorm: 'saldoruim', senha: null,
        criado: agora, visto: agora, seq: 3,
        moedas: -50, skins: ['RAIO', 'INVENTADA'], skin: 'FANTASMA', wskin: null,
        loadout: { kit: 99, itemFantasma: 2 }, inventario: { skins: [], wskins: [], roupas: [] },
        visual: { cores: { c1: '#4cc9f0', c2: '#23262e' }, modelo: 'padrao', cabelo: 'curto', genero: 'm',
                  oculos: 'nenhum', bone: 'nenhum', mochila: 'nenhuma', foto: null },
        stats: { p: 2, v: 9, a: 3 }, rk: 0, lk: { wk: 0, k: 0 }, passPts: 0, conq: [], hsT: 0, bausT: 0,
        missoes: { data: null, lista: [] }, temporada: { id: '2026-12', rk: 0, p: 0, v: 0 }, cla: null, amigos: [],
        migracao: { local: true, quando: agora, rankedElegivel: false, origem: 'local' },
        antiAbuso: { killsCreditadosHora: 0, janelaKills: 0, moedasSoloDia: 0, diaSolo: null, ultimoRelatoSolo: 0, proxRecompensaEm: 0 }
      },
      c_suja0000002: {
        id: 'c_suja0000002', nick: 'SaldoRuim', nickNorm: 'saldoruim', senha: null,
        criado: agora, visto: agora, seq: -1, moedas: 100, skins: ['RAIO'], skin: 'RAIO', wskin: null,
        loadout: {}, inventario: { skins: [], wskins: [], roupas: [] },
        visual: { cores: { c1: '#4cc9f0', c2: '#23262e' }, modelo: 'padrao', cabelo: 'curto', genero: 'm',
                  oculos: 'nenhum', bone: 'nenhum', mochila: 'nenhuma', foto: null },
        stats: { p: 0, v: 0, a: 0 }, rk: 0, lk: { wk: 0, k: 0 }, passPts: 0, conq: [], hsT: 0, bausT: 0,
        missoes: { data: null, lista: [] }, temporada: { id: '2026-12', rk: 0, p: 0, v: 0 }, cla: null, amigos: [],
        migracao: { local: false, quando: null, rankedElegivel: true, origem: null },
        antiAbuso: { killsCreditadosHora: 0, janelaKills: 0, moedasSoloDia: 0, diaSolo: null, ultimoRelatoSolo: 0, proxRecompensaEm: 0 }
      }
    },
    sessoes: { [hashSessao]: { id: 'c_naoexiste01', criado: agora, visto: agora, ip: '127.0.0.1' } },
    nomes: { saldoruim: 'c_suja0000001', fantasma: 'c_naoexiste01' },
    partidas: []
  };
  fs.writeFileSync(path.join(dados, 'estado.json'), JSON.stringify(sujo));

  console.log('\n[1] boot aponta as invariantes quebradas em vez de corrigir calado');
  let servidor = await subirServidor(dados, porta);
  try {
    const diag = (await get(porta, '/api/diagnostico')).corpo;
    const campos = diag.violacoes.map(v => v.campo + ':' + v.problema).join(' | ');
    checar('diagnóstico sob demanda roda e responde', diag && typeof diag.ok === 'boolean', diag && diag.ok);
    const saude = (await get(porta, '/api/saude')).corpo;
    checar('violações do boot ficam registradas em /api/saude', saude.violacoes >= 5, saude.violacoes);
    const log = servidor.logs();
    checar('boot registra o problema no log de erros', /violação|invariante/i.test(log), log.slice(-300));
    checar('arquivo de erros sobrevive ao processo', fs.existsSync(path.join(dados, 'erros.log')));
    checar('backup da abertura foi criado', fs.existsSync(path.join(dados, 'backups')) &&
      fs.readdirSync(path.join(dados, 'backups')).some(f => /^estado-.*\.json$/.test(f)));
    // depois do boot o estado vivo está saneado: nada mais a apontar
    // o boot corrige saldo/skin/loadout, mas não renomeia ninguém: o nick duplicado segue sendo apontado
    checar('depois do boot sobra só o nick duplicado apontado (sem renomear ninguém)',
      diag.totalViolacoes === 2 && diag.violacoes.every(v => v.conta === 'c_suja0000002' && /nickNorm|nomes/.test(v.campo)), diag.violacoes);
    checar('saldo negativo e skin inventada não sobrevivem ao boot', (() => {
      const e = conta_(dados);
      const c = e.contas.c_suja0000001;
      return c.moedas >= 0 && c.skins.every(s => ['RAIO', 'FÚRIA', 'NEON', 'TÓXICA', 'OURO', 'FANTASMA'].includes(s));
    })(), conta_(dados) && conta_(dados).contas.c_suja0000001);
  } catch (e) {
    falhou.push('[1] exceção: ' + e.message);
    console.log('  ❌ exceção:', e.message);
  }

  console.log('\n[2] auditoria: cada evento econômico deixa uma linha com conta, tipo, valor e motivo');
  let A = null, B = null;
  try {
    A = await abrir(porta);
    A.envia({ t: 'criar', nick: 'Auditor', senha: 'senha123' });
    await A.espera(m => m.t === 'contaOk' || m.t === 'erro', 8000, 'criar Auditor');
    A.envia({ t: 'migrar', dados: { moedas: 2000, stats: { p: 5, v: 2, a: 30 }, passPts: 4 } });
    await A.espera(m => m.t === 'perfil' || m.t === 'erro', 6000, 'migração');
    A.envia({ t: 'loja', acao: 'comprar', id: 'NEON', seq: 1 });
    await A.espera(m => m.t === 'perfil' || m.t === 'erro', 5000, 'compra de skin');
    A.envia({ t: 'loadout', acao: 'comprar', item: 'kit', seq: 2 });
    await A.espera(m => m.t === 'perfil' || m.t === 'erro', 5000, 'compra de loadout');
    A.envia({ t: 'visual', campo: 'modelo', valor: 'jaqueta', seq: 3 });
    await A.espera(m => m.t === 'perfil' || m.t === 'erro', 5000, 'visual');
    A.envia({ t: 'partida', tipo: 'solo', kills: 3, venceu: false, seq: 4 });
    await A.espera(m => m.t === 'perfil' || m.t === 'erro', 5000, 'partida solo');
    A.envia({ t: 'perfil' });
    const pA = await A.espera(m => m.t === 'perfil' || m.t === 'erro', 5000, 'perfil');
    const relogin = await abrir(porta);
    relogin.envia({ t: 'entrar', nick: 'Auditor', senha: 'senha123' });
    await relogin.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'login auditado');
    relogin.fecha();

    B = await abrir(porta);
    B.envia({ t: 'entrar', nick: 'Auditor', senha: 'errada12' });
    await B.espera(m => m.t === 'erro', 6000, 'login falho');

    await esperar(400);
    const linhas = fs.readFileSync(path.join(dados, 'auditoria.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    const tipos = linhas.map(l => l.tipo);
    for (const t of ['conta_criada', 'login', 'migracao', 'compra_skin', 'compra_loadout', 'visual', 'partida_solo', 'login_falhou']) {
      checar('auditoria registra "' + t + '"', tipos.includes(t), tipos);
    }
    const compra = linhas.find(l => l.tipo === 'compra_skin');
    checar('linha de compra tem conta, item, valor e saldo', !!compra && !!compra.conta && compra.item === 'NEON' && compra.valor === -150 && typeof compra.moedas === 'number', compra);
    checar('linha de compra tem timestamp e motivo', !!compra && compra.t > 0 && compra.motivo === 'loja', compra);
    const soloLinha = linhas.find(l => l.tipo === 'partida_solo');
    checar('linha da partida solo tem valor e motivo', !!soloLinha && typeof soloLinha.valor === 'number' && !!soloLinha.motivo, soloLinha);
    const falha = linhas.find(l => l.tipo === 'login_falhou');
    checar('login falho é auditado sem vazar senha', !!falha && falha.conta === null && !JSON.stringify(falha).includes('errada12'), falha);
    checar('auditoria nunca guarda senha nem token', !fs.readFileSync(path.join(dados, 'auditoria.log'), 'utf8').match(/senha123|"senha"|token/i));
    checar('assinatura de sequência: auditoria é append-only (tem ordem crescente)', linhas.every((l, i) => i === 0 || l.t >= linhas[i - 1].t));
    A.fecha();
  } catch (e) {
    falhou.push('[2] exceção: ' + e.message);
    console.log('  ❌ exceção:', e.message);
  }

  console.log('\n[3] backup e restauração de ponta a ponta');
  const antes = conta_(dados);
  const idPrincipal = Object.keys(antes.contas).find(id => antes.contas[id].nick === 'Auditor');
  const saldoAntes = antes.contas[idPrincipal].moedas;
  try {
    const pedido = (await get(porta, '/api/backup')).corpo;
    checar('/api/backup cria um backup na hora', pedido.ok === true && !!pedido.arquivo && fs.existsSync(pedido.arquivo), pedido);
    const listaAntes = pedido.backups.length;
    checar('backups aparecem listados', listaAntes >= 1, listaAntes);

    // o servidor "morre" e o arquivo é corrompido; depois restaura o backup e confere o saldo
    servidor.proc.kill();
    await esperar(500);
    fs.writeFileSync(path.join(dados, 'estado.json'), '{"quebrado": ');
    const ferramenta = path.join(RAIZ, 'ferramentas', 'restaurar-backup.js');
    const saida = require('child_process').execFileSync(process.execPath, [ferramenta, '--ultimo'],
      { env: Object.assign({}, process.env, { DADOS: dados }), encoding: 'utf8' });
    checar('script de restauração roda e reporta o que voltou', /restaurado de/.test(saida) && /contas/.test(saida), saida.trim().split('\n').slice(0, 2));
    const restaurado = conta_(dados);
    checar('estado restaurado é JSON válido com as contas', !!restaurado && Object.keys(restaurado.contas).length >= 2, restaurado && Object.keys(restaurado.contas).length);
    checar('saldo do jogador sobrevive à restauração', !!restaurado && restaurado.contas[idPrincipal] && restaurado.contas[idPrincipal].moedas === saldoAntes,
      { esperado: saldoAntes, veio: restaurado && restaurado.contas[idPrincipal] && restaurado.contas[idPrincipal].moedas });
    checar('o estado corrompido é guardado, não descartado',
      fs.readdirSync(dados).some(f => f.startsWith('estado.json.antes-de-restaurar-')), fs.readdirSync(dados));

    servidor = await subirServidor(dados, porta);
    const saude = (await get(porta, '/api/saude')).corpo;
    checar('servidor volta depois da restauração', saude.ok === true && saude.contas >= 2, saude);
    const login = await abrir(porta);
    login.envia({ t: 'entrar', nick: 'Auditor', senha: 'senha123' });
    const okLogin = await login.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'login pós-restauração');
    checar('dá para entrar na conta restaurada', okLogin.t === 'contaOk' && okLogin.perfil.moedas === saldoAntes, okLogin.codigo || okLogin.perfil.moedas);
    login.fecha();

    // backup ilegível é recusado pelo script
    const ruim = path.join(dados, 'backup-ruim.json');
    fs.writeFileSync(ruim, 'isto não é json');
    let recusou = false;
    try {
      require('child_process').execFileSync(process.execPath, [ferramenta, ruim],
        { env: Object.assign({}, process.env, { DADOS: dados }), stdio: 'pipe' });
    } catch (e) { recusou = true; }
    checar('script recusa backup ilegível', recusou === true);
  } catch (e) {
    falhou.push('[3] exceção: ' + e.message);
    console.log('  ❌ exceção:', e.message);
  }

  console.log('\n[4] /api/saude dá sinal de vida completo');
  try {
    const saude = (await get(porta, '/api/saude')).corpo;
    checar('saúde traz contas e sessões', typeof saude.contas === 'number' && typeof saude.sessoes === 'number', saude);
    checar('saúde traz tamanho do arquivo e hora do último flush', saude.arquivo && saude.arquivo.bytes > 0 && typeof saude.arquivo.gravadoEm === 'number', saude.arquivo);
    checar('saúde traz auditoria, backups e erros recentes',
      saude.auditoria && saude.auditoria.bytes > 0 && typeof saude.backups === 'number' && Array.isArray(saude.errosRecentes), saude);
    checar('saúde conta o uptime em segundos', typeof saude.tempo === 'number' && saude.tempo >= 0, saude.tempo);
  } catch (e) {
    falhou.push('[4] exceção: ' + e.message);
    console.log('  ❌ exceção:', e.message);
  }

  try { if (B) B.fecha(); } catch (e) {}
  try { servidor.proc.kill(); } catch (e) {}
  try { fs.rmSync(dados, { recursive: true, force: true }); } catch (e) {}

  console.log('\n' + ok.length + ' ok / ' + falhou.length + ' falhas');
  if (falhou.length) { console.log(falhou.join('\n')); process.exit(1); }
})();
