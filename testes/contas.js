'use strict';
// F1.1 — contas no servidor: cadastro, login, sessão, persistência, economia e compatibilidade.
// Uso: node testes/contas.js   (sem dependências: cliente WebSocket mínimo em cima de `net`)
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
  else {
    falhou.push(nome + (extra !== undefined ? ' → ' + JSON.stringify(extra) : ''));
    console.log('  ❌ ' + nome + (extra !== undefined ? ' → ' + JSON.stringify(extra) : ''));
  }
}

// ----- cliente WebSocket mínimo (texto, mascarado, sem dependência) -----

function frame(txt) {
  const b = Buffer.from(txt);
  const mask = crypto.randomBytes(4);
  let head;
  if (b.length < 126) head = Buffer.from([0x81, 0x80 | b.length]);
  else if (b.length < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 0x80 | 126; head.writeUInt16BE(b.length, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(b.length), 2); }
  const corpo = Buffer.alloc(b.length);
  for (let i = 0; i < b.length; i++) corpo[i] = b[i] ^ mask[i & 3];
  return Buffer.concat([head, mask, corpo]);
}

function lerFrame(buf) {
  if (buf.length < 2) return null;
  const op = buf[0] & 0x0f;
  let len = buf[1] & 0x7f, off = 2;
  if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); off = 4; }
  else if (len === 127) { if (buf.length < 10) return null; len = Number(buf.readBigUInt64BE(2)); off = 10; }
  if (buf.length < off + len) return null;
  return { op, payload: buf.subarray(off, off + len), total: off + len };
}

class Cliente {
  constructor(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    this.fila = [];
    this.esperas = [];
    this.fechado = false;
    sock.on('error', () => { this.fechado = true; });
    sock.on('close', () => { this.fechado = true; });
  }

  static abrir(porta) {
    return new Promise((resolve, reject) => {
      const sock = net.connect(porta, '127.0.0.1');
      const cli = new Cliente(sock);
      let cru = Buffer.alloc(0), pronto = false;
      const chave = crypto.randomBytes(16).toString('base64');
      const limite = setTimeout(() => reject(new Error('handshake WebSocket não completou')), 5000);
      sock.on('connect', () => {
        sock.write('GET / HTTP/1.1\r\nHost: 127.0.0.1:' + porta + '\r\nUpgrade: websocket\r\n' +
                   'Connection: Upgrade\r\nSec-WebSocket-Key: ' + chave + '\r\nSec-WebSocket-Version: 13\r\n\r\n');
      });
      const aoDado = (d) => {
        if (pronto) return;
        cru = Buffer.concat([cru, d]);
        const fim = cru.indexOf('\r\n\r\n');
        if (fim < 0) return;
        const cabecalho = cru.subarray(0, fim).toString();
        clearTimeout(limite);
        if (!/101 Switching Protocols/.test(cabecalho)) { reject(new Error('handshake recusado')); return; }
        pronto = true;
        cli.buf = cru.subarray(fim + 4);
        cli.processar();
        sock.removeListener('data', aoDado);
        sock.on('data', (x) => cli.receber(x));
        resolve(cli);
      };
      sock.on('data', aoDado);
      sock.on('error', reject);
    });
  }

  receber(d) {
    this.buf = Buffer.concat([this.buf, d]);
    this.processar();
  }

  processar() {
    for (;;) {
      const f = lerFrame(this.buf);
      if (!f) return;
      this.buf = this.buf.subarray(f.total);
      if (f.op !== 0x1) continue;
      let m;
      try { m = JSON.parse(f.payload.toString()); } catch (e) { continue; }
      this.distribuir(m);
    }
  }

  distribuir(m) {
    const i = this.esperas.findIndex(w => w.pred(m));
    if (i >= 0) {
      const w = this.esperas.splice(i, 1)[0];
      clearTimeout(w.timer);
      w.resolve(m);
      return;
    }
    this.fila.push(m);
    if (this.fila.length > 200) this.fila.shift();
  }

  espera(pred, ms = 5000, rotulo = 'mensagem') {
    const i = this.fila.findIndex(pred);
    if (i >= 0) return Promise.resolve(this.fila.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      w.timer = setTimeout(() => {
        this.esperas = this.esperas.filter(x => x !== w);
        reject(new Error('timeout esperando ' + rotulo));
      }, ms);
      this.esperas.push(w);
    });
  }

  envia(obj) { this.sock.write(frame(JSON.stringify(obj))); }

  fecha() { try { this.sock.destroy(); } catch (e) {} }
}

// ----- servidor -----

function subirServidor(dados, porta) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ['server.js'], {
      cwd: RAIZ, env: Object.assign({}, process.env, { DADOS: dados, PORT: String(porta) }), stdio: ['ignore', 'pipe', 'pipe']
    });
    let saida = '';
    const limite = setTimeout(() => reject(new Error('servidor não subiu:\n' + saida)), 10000);
    const ler = (d) => {
      saida += d.toString();
      if (saida.includes('servidor online na porta')) { clearTimeout(limite); resolve({ proc, porta, logs: () => saida }); }
    };
    proc.stdout.on('data', ler);
    proc.stderr.on('data', ler);
    proc.on('exit', (c) => { if (!saida.includes('servidor online na porta')) { clearTimeout(limite); reject(new Error('servidor morreu (' + c + '):\n' + saida)); } });
  });
}

function portaSaude(porta) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: porta, path: '/api/saude', timeout: 4000 }, (res) => {
      let corpo = '';
      res.on('data', (d) => { corpo += d; });
      res.on('end', () => { try { resolve(JSON.parse(corpo)); } catch (e) { reject(new Error('resposta inválida: ' + corpo)); } });
    });
    req.on('timeout', () => req.destroy(new Error('timeout em /api/saude')));
    req.on('error', reject);
  });
}

async function parar(servidor) {
  servidor.proc.kill();
  await esperar(400);
}

function portaVaga() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

// ----- cenário -----

(async () => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-f11-'));
  const porta = await portaVaga();
  let servidor = await subirServidor(dados, porta);
  const arqEstado = path.join(dados, 'estado.json');
  let a = null, b = null, c = null, antigo = null;

  try {
    console.log('\n[1] boot, /api/saude e o arquivo com escrita atômica');
    const saude0 = await portaSaude(porta);
    checar('/api/saude responde ok', saude0.ok === true && saude0.versao === 1, saude0);
    checar('primeiro boot cria dados/estado.json', fs.existsSync(arqEstado));
    checar('nenhum .tmp fica para trás', !fs.existsSync(arqEstado + '.tmp'));

    console.log('\n[2] criar conta');
    a = await Cliente.abrir(porta);
    a.envia({ t: 'ola', v: 2, cliente: '2d' });
    const ola = await a.espera(m => m.t === 'ola', 3000, 'ola');
    checar('handshake de versão responde ola/v2', ola.v === 2 && ola.contas === true, ola);

    a.envia({ t: 'criar', nick: 'ProGamerBR', senha: 'segredo1' });
    const criada = await a.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'contaOk');
    checar('criar conta devolve contaOk', criada.t === 'contaOk', criada);
    checar('token de sessão tem 43 chars', typeof criada.token === 'string' && criada.token.length === 43, criada.token);
    checar('id opaco no formato c_ + 10 hex', /^c_[0-9a-f]{10}$/.test(criada.perfil.id), criada.perfil.id);
    checar('conta nasce com 100 moedas e as skins grátis',
      criada.perfil.moedas === 100 && criada.perfil.skins.length === 2, criada.perfil);
    checar('contaOk manda o catálogo com preços',
      criada.conteudo && criada.conteudo.skins.length === 6 && criada.conteudo.skins[5].preco === 400, criada.conteudo && criada.conteudo.skins);
    checar('nenhuma senha/token no perfil', !('senha' in criada.perfil) && !('token' in criada.perfil));
    const tokenA = criada.token, idA = criada.perfil.id;

    console.log('\n[3] nick duplicado e sanidade de entrada');
    b = await Cliente.abrir(porta);
    b.envia({ t: 'criar', nick: 'ProGamerBR', senha: 'outra123' });
    let e = await b.espera(m => m.t === 'erro', 4000, 'erro duplicado');
    checar('nick exatamente igual é recusado', e.codigo === 'NICK_OCUPADO', e);
    b.envia({ t: 'criar', nick: 'PROGAMERBR', senha: 'outra123' });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro variação de caixa');
    checar('nick com outra caixa também é recusado', e.codigo === 'NICK_OCUPADO', e);
    b.envia({ t: 'criar', nick: '  progamerbr  ', senha: 'outra123' });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro com espaços');
    checar('nick com espaços em volta cai no mesmo índice', e.codigo === 'NICK_OCUPADO', e);
    b.envia({ t: 'criar', nick: 'a', senha: 'valida123' });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro nick curto');
    checar('nick com 1 caractere é NICK_INVALIDO', e.codigo === 'NICK_INVALIDO', e);
    b.envia({ t: 'criar', nick: 'joãozinho', senha: 'valida123' });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro nick com acento');
    checar('nick fora do allowlist (acento) é NICK_INVALIDO', e.codigo === 'NICK_INVALIDO', e);
    b.envia({ t: 'criar', nick: 'NovoJogador', senha: '123' });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro senha curta');
    checar('senha com 3 caracteres é SENHA_CURTA', e.codigo === 'SENHA_CURTA', e);
    b.envia({ t: 'criar', nick: 'NovoJogador', senha: 'x'.repeat(40) });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro senha longa');
    checar('senha acima de 32 é recusada', e.codigo === 'SENHA_INVALIDA', e);

    console.log('\n[4] login e sessão');
    b.envia({ t: 'entrar', nick: 'ProGamerBR', senha: 'errada99' });
    e = await b.espera(m => m.t === 'erro', 6000, 'erro credenciais');
    checar('senha errada devolve CREDENCIAIS', e.codigo === 'CREDENCIAIS', e);
    b.envia({ t: 'entrar', nick: 'ProGamerBR', senha: 'segredo1' });
    const entrou = await b.espera(m => m.t === 'contaOk', 6000, 'contaOk login');
    checar('login correto devolve contaOk', entrou.t === 'contaOk' && entrou.perfil.id === idA, entrou.perfil && entrou.perfil.id);
    checar('login gera token novo (≠ do cadastro)', entrou.token !== tokenA);
    const tokenB = entrou.token;

    c = await Cliente.abrir(porta);
    c.envia({ t: 'sessao', token: tokenB });
    const viaToken = await c.espera(m => m.t === 'contaOk' || m.t === 'erro', 4000, 'contaOk sessao');
    checar('token válido reabre a mesma conta', viaToken.t === 'contaOk' && viaToken.perfil.id === idA, viaToken.codigo);
    c.envia({ t: 'sessao', token: tokenB.slice(0, -1) + (tokenB.endsWith('A') ? 'B' : 'A') });
    e = await c.espera(m => m.t === 'erro', 4000, 'erro sessao adulterada');
    checar('token adulterado é SESSAO_INVALIDA', e.codigo === 'SESSAO_INVALIDA', e);
    c.envia({ t: 'sessao', token: 'x'.repeat(43) });
    e = await c.espera(m => m.t === 'erro', 4000, 'erro sessao inventada');
    checar('token inventado é SESSAO_INVALIDA', e.codigo === 'SESSAO_INVALIDA', e);
    const semSessao = await Cliente.abrir(porta);
    semSessao.envia({ t: 'loja', acao: 'comprar', id: 'NEON', seq: 1 });
    e = await semSessao.espera(m => m.t === 'erro', 4000, 'erro sem sessao');
    checar('pedido econômico sem sessão é SEM_SESSAO', e.codigo === 'SEM_SESSAO', e);
    semSessao.fecha();

    console.log('\n[5] economia: sem moeda, migração e compra');
    b.envia({ t: 'loja', acao: 'comprar', id: 'FANTASMA', seq: 1 });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro moedas');
    checar('comprar sem saldo é MOEDAS_INSUFICIENTES', e.codigo === 'MOEDAS_INSUFICIENTES', e);
    b.envia({ t: 'loja', acao: 'comprar', id: 'FANTASMA', seq: 1 });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro replay');
    checar('mesmo seq de novo é SEQ_ANTIGO', e.codigo === 'SEQ_ANTIGO', e);
    b.envia({ t: 'loja', acao: 'comprar', id: 'NAOEXISTE', seq: 2 });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro item');
    checar('skin fora do catálogo é ITEM_DESCONHECIDO', e.codigo === 'ITEM_DESCONHECIDO', e);
    b.envia({ t: 'perfil' });
    const antes = await b.espera(m => m.t === 'perfil', 4000, 'perfil antes');
    checar('saldo intacto depois das recusas', antes.moedas === 100, antes.moedas);

    b.envia({ t: 'migrar', dados: { moedas: 1240, skins: ['RAIO', 'NEON'], skin: 'NEON', stats: { p: 37, v: 9, a: 210 },
                                     passPts: 6, rk: 450, conq: ['v1', 'hackeado'], hsT: 4 } });
    const mig = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 5000, 'perfil migração');
    checar('migração importa moedas com teto', mig.moedas === 1240, mig.moedas);
    checar('migração importa stats', mig.stats && mig.stats.p === 37 && mig.stats.v === 9 && mig.stats.a === 210, mig.stats);
    checar('migração zera o RP e tira a elegibilidade do ranqueado',
      mig.rk === 0 && mig.migracao.rankedElegivel === false, mig.migracao);
    checar('migração filtra conquista fora da tabela', Array.isArray(mig.conq) && mig.conq.length === 1 && mig.conq[0] === 'v1', mig.conq);
    checar('migração filtra skin fora do catálogo', mig.skins.length === 2 && !mig.skins.includes('HACKEADA'), mig.skins);
    b.envia({ t: 'migrar', dados: { moedas: 50000 } });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro migração dupla');
    checar('segunda migração é MIGRACAO_USADA', e.codigo === 'MIGRACAO_USADA', e);

    b.envia({ t: 'loja', acao: 'comprar', id: 'TÓXICA', seq: 3 });
    const compra = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil compra');
    checar('compra debita o preço do servidor', compra.moedas === 1040 && compra.skins.includes('TÓXICA'), compra.moedas);
    checar('compra já equipa a skin', compra.skin === 'TÓXICA', compra.skin);
    b.envia({ t: 'loja', acao: 'comprar', id: 'TÓXICA', seq: 4 });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro ja tem');
    checar('comprar skin que já tem é JA_TEM', e.codigo === 'JA_TEM', e);

    b.envia({ t: 'loadout', acao: 'comprar', item: 'kit', seq: 5 });
    let ld = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil kit');
    checar('comprar kit debita 60 e conta 1', ld.moedas === 980 && ld.loadout.kit === 1, ld.loadout);
    b.envia({ t: 'loadout', acao: 'comprar', item: 'kit', seq: 6 });
    ld = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil kit 2');
    b.envia({ t: 'loadout', acao: 'comprar', item: 'parede', seq: 7 });
    ld = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil parede');
    checar('loadout acumula itens', ld.loadout.kit === 2 && ld.loadout.parede === 1, ld.loadout);

    b.envia({ t: 'passe', acao: 'equipar', tier: 2, seq: 8 });
    const ps = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil passe');
    checar('tier do passe liberado pinta a arma', ps.wskin === '#ffd23f', ps.wskin);
    b.envia({ t: 'passe', acao: 'equipar', tier: 8, seq: 9 });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro passe bloqueado');
    checar('tier sem pontos é PASSE_BLOQUEADO', e.codigo === 'PASSE_BLOQUEADO', e);

    b.envia({ t: 'visual', campo: 'cores', valor: { c1: '#123456', c2: '#654321' }, seq: 10 });
    const vis = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil visual');
    checar('visual aceita cores válidas', vis.visual.cores.c1 === '#123456', vis.visual.cores);
    b.envia({ t: 'visual', campo: 'cores', valor: { c1: 'javascript:', c2: '#654321' }, seq: 11 });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro visual inválido');
    checar('visual recusa valor fora da allowlist', e.codigo === 'ITEM_DESCONHECIDO', e);
    b.envia({ t: 'visual', campo: 'modelo', valor: 'jaqueta', seq: 12 });
    const visOk = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil visual catálogo');
    checar('visual aceita modelo do catálogo do vestiário', visOk.visual && visOk.visual.modelo === 'jaqueta', visOk.codigo);
    b.envia({ t: 'visual', campo: 'modelo', valor: 'modeloInventado', seq: 13 });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro modelo fora do catálogo');
    checar('visual recusa modelo fora do catálogo', e.codigo === 'ITEM_DESCONHECIDO', e);
    b.envia({ t: 'visual', campo: 'genero', valor: 'x', seq: 14 });
    e = await b.espera(m => m.t === 'erro', 4000, 'erro genero fora do catálogo');
    checar('visual recusa gênero fora do catálogo', e.codigo === 'ITEM_DESCONHECIDO', e);
    b.envia({ t: 'loadout', acao: 'comprar', item: 'municao', seq: 15 });
    const munBox = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil municao');
    checar('compra de caixa de munição entra no loadout', munBox.loadout && munBox.loadout.municao === 1, munBox.loadout);
    checar('perfil devolve o seq para o cliente continuar', typeof munBox.seq === 'number' && munBox.seq === 15, munBox.seq);
    // duas caixas a mais do que cabe na reserva: o excedente tem de voltar para a conta
    b.envia({ t: 'loadout', acao: 'comprar', item: 'municao', seq: 16 });
    await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil municao 2');
    b.envia({ t: 'loadout', acao: 'comprar', item: 'municao', seq: 17 });
    const mun3 = await b.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil municao 3');
    checar('três caixas de munição compradas', mun3.loadout && mun3.loadout.municao === 3, mun3.loadout);

    console.log('\n[6] join com conta: o servidor monta e consome o loadout');
    b.envia({ t: 'join' });
    const bem = await b.espera(m => m.t === 'bemvindo', 5000, 'bemvindo conta');
    checar('bemvindo traz o nick da conta, não o do cliente', bem.nick === 'ProGamerBR', bem.nick);
    checar('bemvindo marca jogador de conta (convidado:false)', bem.convidado === false, bem.convidado);
    checar('inventário vem do loadout da conta', bem.inv.k === 2 && bem.inv.p === 1, bem.inv);
    checar('loadout aplicado vai como lo para os outros clientes', bem.lo.kit === 2 && bem.lo.parede === 1, bem.lo);
    b.envia({ t: 'perfil' });
    const depois = await b.espera(m => m.t === 'perfil', 4000, 'perfil pós-join');
    checar('loadout aplicado foi consumido da conta', !depois.loadout.kit && !depois.loadout.parede, depois.loadout);
    checar('caixa de munição é consumida e vem como {caixas, arma}',
      bem.municao && bem.municao.caixas === 2 && bem.municao.arma === 'pistola', bem.municao);
    checar('só as caixas que cabem na reserva são consumidas (sobrou 1 na conta)',
      depois.loadout.municao === 1, depois.loadout);

    const convidado = await Cliente.abrir(porta);
    convidado.envia({ t: 'join', nick: 'Velho' });
    const bemConvidado = await convidado.espera(m => m.t === 'bemvindo', 5000, 'bemvindo convidado');
    checar('visitante entra sem conta e sem progresso', bemConvidado.convidado === true && bemConvidado.conta === null, bemConvidado.convidado);
    checar('visitante vê o jogador de conta na partida', bemConvidado.jogadores.some(j => j.nick === 'ProGamerBR'), bemConvidado.jogadores.map(j => j.nick));
    const vistoDeFora = bemConvidado.jogadores.find(j => j.nick === 'ProGamerBR');
    checar('arsenal de conta começa só com a pistola', JSON.stringify(vistoDeFora.armas) === '["pistola"]', vistoDeFora.armas);

    // inventário de conta só diminui
    b.envia({ t: 'inv', k: 9, p: 3, g: 0, f: 0, d: 0, a: 0 });
    const invVisto = await convidado.espera(m => m.t === 'inv', 4000, 'inv do jogador de conta');
    checar('inventário de conta não pode aumentar pelo cliente', invVisto.k === 2 && invVisto.p === 1, invVisto);

    console.log('\n[7] cliente da main continua jogando (join cru, sem conta)');
    const clienteMain = await Cliente.abrir(porta);
    clienteMain.envia({ t: 'join', nick: localStorageSimulado() });
    const bemMain = await clienteMain.espera(m => m.t === 'bemvindo', 5000, 'bemvindo cliente main');
    checar('cliente da main recebe bemvindo com eu/jogadores/zona/loot',
      !!bemMain.eu && Array.isArray(bemMain.jogadores) && !!bemMain.zona && Array.isArray(bemMain.loot), Object.keys(bemMain));
    checar('cliente da main entra como visitante', bemMain.convidado === true);
    clienteMain.envia({ t: 'estado', x: 640, y: 480, ang: 0.5, hp: 100, arma: 'rifle' });
    const est = await b.espera(m => m.t === 'estado' && m.x === 640, 4000, 'estado do cliente main');
    checar('estado do cliente da main chega nos outros jogadores', est.x === 640 && est.y === 480, est);
    clienteMain.envia({ t: 'morri', assassino: bem.id });
    const morte = await b.espera(m => m.t === 'morri' && m.id === bemMain.id, 4000, 'morri do cliente main');
    checar('morri do cliente da main continua sendo retransmitido', morte.nickA === 'ProGamerBR', morte.nickA);
    clienteMain.envia({ t: 'mensagemQueNaoExiste' });
    clienteMain.envia({ t: 'chat', msg: 'oi' });
    const chat = await b.espera(m => m.t === 'chat', 4000, 'chat depois de mensagem desconhecida');
    checar('mensagem desconhecida é ignorada sem derrubar a conexão', chat.msg === 'oi', chat);

    // segredo no disco: token só em sha256
    await esperar(700);
    const cru = fs.readFileSync(arqEstado, 'utf8');
    const salvo = JSON.parse(cru);
    checar('token não aparece em claro no estado.json', !cru.includes(tokenA) && !cru.includes(tokenB));
    checar('sessões guardadas como sha256 (64 hex)',
      Object.keys(salvo.sessoes).length > 0 && Object.keys(salvo.sessoes).every(h => /^[0-9a-f]{64}$/.test(h)),
      Object.keys(salvo.sessoes));
    checar('senha guardada como scrypt com salt próprio',
      salvo.contas[idA].senha.alg === 'scrypt' && !!salvo.contas[idA].senha.salt && salvo.contas[idA].senha.N === 16384);
    checar('índice de nicks normalizado', salvo.nomes['progamerbr'] === idA, salvo.nomes);

    console.log('\n[8] restart do processo preserva contas, saldo e token');
    a.fecha(); b.fecha(); c.fecha(); convidado.fecha(); clienteMain.fecha();
    await esperar(700); // janela do debounce de gravação (400 ms)
    await parar(servidor);
    servidor = await subirServidor(dados, porta);
    const saude1 = await portaSaude(porta);
    checar('servidor volta com a conta no disco', saude1.contas === 1, saude1);
    const depoisRestart = await Cliente.abrir(porta);
    depoisRestart.envia({ t: 'sessao', token: tokenB });
    const sessaoRestart = await depoisRestart.espera(m => m.t === 'contaOk' || m.t === 'erro', 5000, 'contaOk pós-restart');
    checar('token continua valendo depois do restart',
      sessaoRestart.t === 'contaOk' && sessaoRestart.perfil.id === idA, sessaoRestart.codigo);
    checar('saldo e skin sobrevivem ao restart',
      sessaoRestart.perfil.moedas === 765 && sessaoRestart.perfil.skin === 'TÓXICA',
      { moedas: sessaoRestart.perfil.moedas, skin: sessaoRestart.perfil.skin });
    depoisRestart.envia({ t: 'entrar', nick: 'ProGamerBR', senha: 'segredo1' });
    const relogin = await depoisRestart.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'login pós-restart');
    checar('senha continua valendo depois do restart', relogin.t === 'contaOk', relogin.codigo);

    // duas gravações com conta: a partir da segunda o .bak também tem a conta
    depoisRestart.envia({ t: 'loja', acao: 'equipar', id: 'NEON', seq: 50 });
    await depoisRestart.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'equipar NEON');
    await esperar(700);
    depoisRestart.envia({ t: 'loja', acao: 'equipar', id: 'TÓXICA', seq: 51 });
    await depoisRestart.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'equipar TÓXICA');
    await esperar(700);
    depoisRestart.fecha();

    console.log('\n[9] estado corrompido não perde tudo (recupera do .bak)');
    await parar(servidor);
    const contaDe = (f) => { try { return Object.keys(JSON.parse(fs.readFileSync(f, 'utf8')).contas || {}).length; } catch (e) { return 'ILEGIVEL'; } };
    checar('.bak guarda a geração anterior com a conta', contaDe(arqEstado + '.bak') === 1, contaDe(arqEstado + '.bak'));
    const bom = fs.readFileSync(arqEstado, 'utf8');
    fs.writeFileSync(arqEstado, bom.slice(0, Math.floor(bom.length / 2)) + '{{{lixo');
    servidor = await subirServidor(dados, porta);
    const saude2 = await portaSaude(porta);
    checar('servidor sobe mesmo com estado.json corrompido', saude2.ok === true, saude2);
    checar('conta recuperada do backup', saude2.contas === 1, { saude2, logs: servidor.logs(), arquivos: fs.readdirSync(dados) });
    const lixo = fs.readdirSync(dados).filter(f => f.startsWith('estado.json.corrompido-'));
    checar('arquivo corrompido é preservado, não apagado', lixo.length >= 1, fs.readdirSync(dados));

    console.log('\n[10] estado.json e .bak ilegíveis: sobe vazio, sem crashar e sem apagar');
    await parar(servidor);
    fs.writeFileSync(arqEstado, 'isto não é json');
    fs.writeFileSync(arqEstado + '.bak', 'nem isto');
    servidor = await subirServidor(dados, porta);
    const saude3 = await portaSaude(porta);
    checar('servidor sobe com os dois arquivos ilegíveis', saude3.ok === true, saude3);
    checar('começa vazio em vez de morrer', saude3.contas === 0, saude3);

    console.log('\n[11] sessão revogada em outro socket perde o direito');
    const rev1 = await Cliente.abrir(porta);
    rev1.envia({ t: 'criar', nick: 'Revoga', senha: 'senha123' });
    const criadaRev = await rev1.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'criar Revoga');
    const tokenRev = criadaRev.token;
    const rev2 = await Cliente.abrir(porta);
    rev2.envia({ t: 'sessao', token: tokenRev });
    await rev2.espera(m => m.t === 'contaOk' || m.t === 'erro', 4000, 'sessao rev2');
    rev1.envia({ t: 'sair' });
    await rev1.espera(m => m.t === 'contaSaiu', 4000, 'contaSaiu');
    await esperar(200);
    rev2.envia({ t: 'perfil' });
    const revogada = await rev2.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'perfil depois do sair');
    checar('socket com sessão revogada em outro aparelho perde o acesso',
      revogada.t === 'erro' && revogada.codigo === 'SEM_SESSAO', revogada);
    rev1.fecha(); rev2.fecha();

    console.log('\n[13] partida online credita no servidor, com decaimento por par');
    const A = await Cliente.abrir(porta);
    A.envia({ t: 'criar', nick: 'Matador', senha: 'senha123' });
    await A.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'criar Matador');
    A.envia({ t: 'join', ranked: true });
    const bemA = await A.espera(m => m.t === 'bemvindo', 6000, 'bemvindo Matador');
    const Bv = await Cliente.abrir(porta);
    Bv.envia({ t: 'criar', nick: 'Vitima', senha: 'senha123' });
    await Bv.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'criar Vitima');
    Bv.envia({ t: 'join' });
    const bemB = await Bv.espera(m => m.t === 'bemvindo', 6000, 'bemvindo Vitima');
    const colados = () => {
      A.envia({ t: 'estado', x: 600, y: 500, ang: 0, hp: 100, arma: 'pistola' });
      Bv.envia({ t: 'estado', x: 640, y: 520, ang: 0, hp: 100, arma: 'pistola' });
    };
    colados();
    await esperar(200);
    Bv.envia({ t: 'morri', assassino: bemA.id });
    const ab1 = await A.espera(m => m.t === 'abate', 4000, 'primeiro abate');
    checar('abate credita as 10 moedas do servidor', ab1.ganho === 10 && ab1.moedas === 110, ab1);
    checar('abate em partida ranqueada dá +2 RP', ab1.rp === 2, ab1.rp);
    checar('abate soma +1 no passe', ab1.passe === 1, ab1.passe);
    Bv.envia({ t: 'morri', assassino: bemA.id });
    await esperar(500);
    checar('repetir o morri da mesma morte não credita de novo', A.fila.filter(m => m.t === 'abate').length === 0);
    await esperar(8600);                       // respawn + janela de 8 s por vítima
    colados();
    await esperar(200);
    Bv.envia({ t: 'morri', assassino: bemA.id });
    const ab2 = await A.espera(m => m.t === 'abate', 4000, 'segundo abate');
    checar('segundo crédito ao mesmo par vale 5 (decaimento)', ab2.ganho === 5, ab2.ganho);
    await esperar(8600);
    colados();
    await esperar(200);
    Bv.envia({ t: 'morri', assassino: bemA.id });
    const ab3 = await A.espera(m => m.t === 'abate', 4000, 'terceiro abate');
    checar('terceiro crédito ao mesmo par vale 2', ab3.ganho === 2, ab3.ganho);
    await esperar(8600);
    colados();
    await esperar(200);
    Bv.envia({ t: 'morri', assassino: bemA.id });
    await esperar(600);
    checar('quartro crédito ao mesmo par não rende mais nada', A.fila.filter(m => m.t === 'abate').length === 0);
    A.envia({ t: 'perfil' });
    const pA = await A.espera(m => m.t === 'perfil', 4000, 'perfil do matador');
    checar('saldo do matador = 100 + 10 + 5 + 2', pA.moedas === 117, pA.moedas);
    checar('stats de abate do matador', pA.stats.a === 4, pA.stats);
    A.fecha(); Bv.fecha();

    console.log('\n[14] solo credita com teto diário de 150 e sem RP');
    const S = await Cliente.abrir(porta);
    S.envia({ t: 'criar', nick: 'SoloTeto', senha: 'senha123' });
    await S.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'criar SoloTeto');
    S.envia({ t: 'partida', tipo: 'solo', kills: 40, venceu: true, seq: 1 });
    const p1 = await S.espera(m => m.t === 'perfil' || m.t === 'erro', 5000, 'partida solo');
    checar('solo respeita o teto de 150 moedas no dia', p1.premio && p1.premio.moedas === 150, p1.premio);
    checar('solo não mexe no RP', p1.rk === 0, p1.rk);
    checar('solo soma partidas, vitórias e abates', p1.stats && p1.stats.p === 1 && p1.stats.v === 1 && p1.stats.a === 40, p1.stats);
    checar('solo soma passe (+1 pela partida, +1 por abate)', p1.passPts === 41, p1.passPts);
    checar('resposta diz que o teto diário foi atingido', /teto/.test(p1.premio.motivo), p1.premio.motivo);
    checar('saldo do solo = 100 + 150', p1.moedas === 250, p1.moedas);
    S.envia({ t: 'partida', tipo: 'solo', kills: 5, venceu: false, seq: 2 });
    const recusa = await S.espera(m => m.t === 'erro', 5000, 'partida recente');
    checar('relato em sequência é recusado (1 a cada 8 min)', recusa.codigo === 'PARTIDA_RECENTE', recusa);
    S.envia({ t: 'partida', tipo: 'solo', kills: 5, venceu: false, seq: 2 });
    const replay = await S.espera(m => m.t === 'erro', 5000, 'replay da partida');
    checar('replay do mesmo seq não credita', replay.codigo === 'SEQ_ANTIGO', replay);
    S.fecha();

    console.log('\n[15] join transacional: sem sinal de vida do cliente, o loadout fica na conta');
    const T = await Cliente.abrir(porta);
    T.envia({ t: 'criar', nick: 'Transacional', senha: 'senha123' });
    await T.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'criar Transacional');
    T.envia({ t: 'loadout', acao: 'comprar', item: 'kit', seq: 1 });
    await T.espera(m => m.t === 'perfil' || m.t === 'erro', 4000, 'kit comprado');
    T.envia({ t: 'join' });
    const bemT = await T.espera(m => m.t === 'bemvindo', 5000, 'bemvindo transacional');
    checar('bemvindo entrega o inventário do loadout', bemT.inv && bemT.inv.k === 1, bemT.inv);
    T.fecha();
    await esperar(500);
    const T2 = await Cliente.abrir(porta);
    T2.envia({ t: 'entrar', nick: 'Transacional', senha: 'senha123' });
    const okT2 = await T2.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'login T2');
    checar('cliente que caiu antes de jogar não perde o kit', okT2.perfil && okT2.perfil.loadout.kit === 1, okT2.perfil && okT2.perfil.loadout);
    T2.envia({ t: 'join' });
    await T2.espera(m => m.t === 'bemvindo', 5000, 'bemvindo T2');
    T2.envia({ t: 'estado', x: 600, y: 500, ang: 0, hp: 100, arma: 'pistola' });
    await esperar(500);
    T2.envia({ t: 'perfil' });
    const depoisT = await T2.espera(m => m.t === 'perfil', 4000, 'perfil depois de jogar');
    checar('quem entra e joga tem o item consumido', !depoisT.loadout.kit, depoisT.loadout);
    T2.fecha();

    // reinicia o servidor: os contadores de cadastro/login são em memória e as seções acima criaram várias contas
    await parar(servidor);
    servidor = await subirServidor(dados, porta);

    console.log('\n[12] limite de tentativas de login');
    const rl = await Cliente.abrir(porta);
    rl.envia({ t: 'criar', nick: 'RateTest', senha: 'senha123' });
    const criadaRl = await rl.espera(m => m.t === 'contaOk' || m.t === 'erro', 6000, 'criar RateTest');
    checar('conta do teste de limite criada', criadaRl.t === 'contaOk', criadaRl.codigo);
    let ultimo = null;
    for (let i = 0; i < 6; i++) {
      rl.envia({ t: 'entrar', nick: 'RateTest', senha: 'errada' + i });
      ultimo = await rl.espera(m => m.t === 'erro', 6000, 'erro login ' + i);
    }
    checar('depois de 5 falhas o login passa a devolver RATE_LIMITE', ultimo.codigo === 'RATE_LIMITE', ultimo);
    rl.envia({ t: 'entrar', nick: 'RateTest', senha: 'senha123' });
    const bloqueado = await rl.espera(m => m.t === 'erro' || m.t === 'contaOk', 6000, 'login bloqueado');
    checar('nem a senha certa passa enquanto o IP está bloqueado', bloqueado.t === 'erro' && bloqueado.codigo === 'RATE_LIMITE', bloqueado.codigo);
    rl.fecha();
  } catch (err) {
    falhou.push('exceção: ' + err.message);
    console.log('❌ exceção:', err.message);
  } finally {
    for (const cli of [a, b, c, antigo]) { try { cli && cli.fecha(); } catch (e) {} }
    try { servidor.proc.kill(); } catch (e) {}
    try { fs.rmSync(dados, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('\n' + ok.length + ' ok / ' + falhou.length + ' falhas');
  if (falhou.length) { console.log(falhou.join('\n')); process.exit(1); }
})();

// o cliente da main manda só o nick que está em localStorage.bf_nick
function localStorageSimulado() { return 'Velho'; }
