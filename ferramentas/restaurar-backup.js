#!/usr/bin/env node
'use strict';
// Restauração do estado do Battlefielders a partir de um backup de dados/backups/.
//
// Uso:
//   node ferramentas/restaurar-backup.js                      lista os backups e o estado atual
//   node ferramentas/restaurar-backup.js --ultimo             restaura o backup mais novo
//   node ferramentas/restaurar-backup.js <arquivo|nome>       restaura um backup específico
//   node ferramentas/restaurar-backup.js <backup> --forcar    não pede confirmação
//
// Sempre pare o servidor antes. O estado atual nunca é apagado: ele vira
// `estado.json.antes-de-restaurar-<timestamp>` ao lado dos dados.
const fs = require('fs');
const path = require('path');

const DADOS = process.env.DADOS ? path.resolve(process.env.DADOS) : path.join(__dirname, '..', 'dados');
const ARQ_ESTADO = path.join(DADOS, 'estado.json');
const DIR_BACKUPS = path.join(DADOS, 'backups');

function lerEstado(arq) {
  try {
    const obj = JSON.parse(fs.readFileSync(arq, 'utf8'));
    if (!obj || typeof obj !== 'object' || !obj.contas || typeof obj.contas !== 'object') {
      return { ok: false, erro: 'não parece um estado.json (sem "contas")' };
    }
    return { ok: true, obj };
  } catch (e) {
    return { ok: false, erro: e.message };
  }
}

function resumo(obj) {
  const contas = obj.contas || {};
  const ids = Object.keys(contas);
  const totalMoedas = ids.reduce((s, id) => s + (Number(contas[id].moedas) || 0), 0);
  const top = ids.map(id => ({ nick: contas[id].nick, moedas: contas[id].moedas, rk: contas[id].rk || 0 }))
    .sort((a, b) => (b.moedas || 0) - (a.moedas || 0)).slice(0, 5);
  return {
    contas: ids.length,
    sessoes: Object.keys(obj.sessoes || {}).length,
    moedasSomadas: totalMoedas,
    criado: obj.criado,
    top
  };
}

function backups() {
  try {
    return fs.readdirSync(DIR_BACKUPS).filter(f => /^estado-.*\.json$/.test(f)).sort();
  } catch (e) {
    return [];
  }
}

function lista() {
  const atual = fs.existsSync(ARQ_ESTADO) ? lerEstado(ARQ_ESTADO) : { ok: false, erro: 'não existe' };
  console.log('Dados em: ' + DADOS);
  if (atual.ok) {
    const r = resumo(atual.obj);
    console.log('estado.json atual: ' + r.contas + ' contas, ' + r.sessoes + ' sessões, ' + r.moedasSomadas + ' 🪙 somadas');
  } else {
    console.log('estado.json atual: ' + atual.erro);
  }
  const lista = backups();
  console.log('\nbackups (' + lista.length + '):');
  for (const nome of lista) {
    const b = lerEstado(path.join(DIR_BACKUPS, nome));
    const info = b.ok ? resumo(b.obj) : null;
    console.log('  ' + nome + (info ? '  — ' + info.contas + ' contas, ' + info.moedasSomadas + ' 🪙 somadas' : '  — ILEGÍVEL'));
  }
  if (!lista.length) console.log('  (nenhum backup ainda — o servidor cria um na abertura e a cada 15 min)');
}

function escolher(arg) {
  const lista = backups();
  if (!lista.length) return { erro: 'não há backups em ' + DIR_BACKUPS };
  if (arg === '--ultimo' || arg === 'ultimo') return { arquivo: path.join(DIR_BACKUPS, lista[lista.length - 1]) };
  const direto = path.resolve(arg);
  if (fs.existsSync(direto)) return { arquivo: direto };
  const porNome = path.join(DIR_BACKUPS, arg);
  if (fs.existsSync(porNome)) return { arquivo: porNome };
  return { erro: 'backup não encontrado: ' + arg };
}

function restaurar(arquivo) {
  const lido = lerEstado(arquivo);
  if (!lido.ok) return { ok: false, erro: 'backup ilegível: ' + lido.erro };
  fs.mkdirSync(DADOS, { recursive: true });
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  if (fs.existsSync(ARQ_ESTADO)) {
    const guarda = ARQ_ESTADO + '.antes-de-restaurar-' + carimbo;
    fs.copyFileSync(ARQ_ESTADO, guarda);
    console.log('estado atual guardado em ' + guarda);
  }
  const tmp = ARQ_ESTADO + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(lido.obj));
  fs.renameSync(tmp, ARQ_ESTADO);
  return { ok: true, resumo: resumo(lido.obj) };
}

const args = process.argv.slice(2).filter(a => a !== '--forcar');
if (!args.length) {
  lista();
  process.exit(0);
}
const alvo = escolher(args[0]);
if (alvo.erro) {
  console.error('❌ ' + alvo.erro);
  process.exit(1);
}
const r = restaurar(alvo.arquivo);
if (!r.ok) {
  console.error('❌ ' + r.erro);
  process.exit(1);
}
console.log('✅ restaurado de ' + alvo.arquivo);
console.log('   ' + r.resumo.contas + ' contas, ' + r.resumo.sessoes + ' sessões, ' + r.resumo.moedasSomadas + ' 🪙 somadas');
for (const t of r.resumo.top) console.log('   • ' + t.nick + ' — ' + t.moedas + ' 🪙' + (t.rk ? ' • ' + t.rk + ' RP' : ''));
console.log('Suba o servidor de novo: node server.js');
