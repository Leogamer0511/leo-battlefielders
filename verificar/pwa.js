'use strict';
// PWA: manifestos, ícones, ciclo do service worker e registro nas duas páginas.
// Roda sem browser, sem servidor e sem porta: o service worker é executado num ambiente
// falso de CacheStorage/fetch, e o registro é testado rodando o <script> inteiro da página
// com e sem navigator.serviceWorker.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const html = require('./lib/html');
const sandbox = require('./lib/sandbox');

const RAIZ = path.join(__dirname, '..');
// Site de projeto do GitHub Pages: o jogo NÃO fica na raiz do domínio.
const SITE = 'https://leogamer0511.github.io/leo-battlefielders/';
const PAGINAS = ['battlefielders.html', 'battlefielders-3d.html'];
const MANIFESTOS = [
  { arquivo: 'manifest.webmanifest', inicio: 'battlefielders-3d.html' },
  { arquivo: 'manifest-2d.webmanifest', inicio: 'battlefielders.html' },
];
const CORES = ['#0a0f1e'];

// ---------------------------------------------------------------- utilidades

const resultados = { ok: [], falha: [] };

function ok(mensagem) {
  resultados.ok.push(mensagem);
  console.log('  OK   ' + mensagem);
}

function falha(mensagem) {
  resultados.falha.push(mensagem);
  console.log('  FALHA ' + mensagem);
}

function conferir(condicao, mensagemOk, mensagemFalha) {
  if (condicao) ok(mensagemOk);
  else falha(mensagemFalha);
  return !!condicao;
}

// CRC-32 sem tabela: implementação independente da que gera os PNGs, para o teste não
// concordar com o mesmo erro duas vezes.
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

// Lê um PNG de verdade: assinatura, blocos, CRC, IHDR e os pixels descomprimidos.
function lerPng(caminho) {
  const bytes = fs.readFileSync(caminho);
  const assinatura = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < assinatura.length; i++) {
    if (bytes[i] !== assinatura[i]) throw new Error('assinatura PNG inválida');
  }

  let pos = 8;
  let ihdr = null;
  let viuFim = false;
  const dados = [];
  let blocos = 0;
  while (pos + 12 <= bytes.length) {
    const tamanho = bytes.readUInt32BE(pos);
    const tipo = bytes.toString('latin1', pos + 4, pos + 8);
    const corpo = bytes.slice(pos + 8, pos + 8 + tamanho);
    const lido = bytes.readUInt32BE(pos + 8 + tamanho);
    const calculado = crc32(bytes.slice(pos + 4, pos + 8 + tamanho));
    if (lido !== calculado) {
      throw new Error('CRC errado no bloco ' + tipo + ': arquivo diz ' + lido.toString(16) + ', contas dão ' + calculado.toString(16));
    }
    if (tipo === 'IHDR') {
      ihdr = {
        largura: corpo.readUInt32BE(0),
        altura: corpo.readUInt32BE(4),
        profundidade: corpo[8],
        tipoCor: corpo[9],
        entrelacado: corpo[12],
      };
    } else if (tipo === 'IDAT') {
      dados.push(corpo);
    } else if (tipo === 'IEND') {
      viuFim = true;
      if (lido !== 0xae426082) throw new Error('CRC do IEND fora do padrão (0xae426082 esperado): ' + lido.toString(16));
    }
    pos += 12 + tamanho;
    blocos++;
  }

  if (!ihdr) throw new Error('sem IHDR');
  if (!viuFim) throw new Error('sem IEND');
  if (ihdr.profundidade !== 8 || ihdr.tipoCor !== 6) {
    throw new Error('formato inesperado: profundidade ' + ihdr.profundidade + ', tipo de cor ' + ihdr.tipoCor + ' (esperado 8/RGBA)');
  }
  if (ihdr.entrelacado !== 0) throw new Error('PNG entrelaçado não é suportado');

  const bruto = zlib.inflateSync(Buffer.concat(dados));
  const passo = 1 + ihdr.largura * 4;
  const esperado = passo * ihdr.altura;
  if (bruto.length !== esperado) {
    throw new Error('pixels descomprimidos com ' + bruto.length + ' B, esperado ' + esperado + ' B (' + ihdr.largura + '×' + ihdr.altura + ')');
  }
  for (let y = 0; y < ihdr.altura; y++) {
    if (bruto[y * passo] !== 0) throw new Error('linha ' + y + ' com filtro ' + bruto[y * passo] + ' (o gerador escreve só filtro 0)');
  }

  const pixel = (x, y) => {
    const base = y * passo + 1 + x * 4;
    return [bruto[base], bruto[base + 1], bruto[base + 2], bruto[base + 3]];
  };

  return { largura: ihdr.largura, altura: ihdr.altura, bytes: bytes.length, blocos, pixel, bruto };
}

// ---------------------------------------------------------------- 1. manifestos

function conferirManifestos() {
  console.log('\nmanifestos — JSON, start_url/scope de site de projeto, ícones');
  for (const item of MANIFESTOS) {
    const absoluto = path.join(RAIZ, item.arquivo);
    if (!fs.existsSync(absoluto)) {
      falha(item.arquivo + ': arquivo não existe');
      continue;
    }
    let dados;
    try {
      dados = JSON.parse(fs.readFileSync(absoluto, 'utf8'));
    } catch (erro) {
      falha(item.arquivo + ': JSON inválido — ' + erro.message);
      continue;
    }

    const baseDoManifesto = SITE + item.arquivo;
    const inicio = new URL(dados.start_url || '', baseDoManifesto);
    const escopo = new URL(dados.scope || '', baseDoManifesto);
    const inicioEsperado = SITE + item.inicio;

    const problemas = [];
    if (!dados.name) problemas.push('sem name');
    if (!dados.short_name) problemas.push('sem short_name');
    if (dados.display !== 'standalone') problemas.push('display=' + dados.display + ' (esperado standalone)');
    if (dados.orientation !== 'landscape') problemas.push('orientation=' + dados.orientation + ' (esperado landscape)');
    if (!/^\.\//.test(String(dados.start_url))) problemas.push('start_url "' + dados.start_url + '" não é relativo (./…)');
    if (!/^\.\/$/.test(String(dados.scope))) problemas.push('scope "' + dados.scope + '" não é ./');
    if (inicio.href !== inicioEsperado) problemas.push('start_url resolve para ' + inicio.href + ', esperado ' + inicioEsperado);
    if (escopo.href !== SITE) problemas.push('scope resolve para ' + escopo.href + ', esperado ' + SITE);
    if (!CORES.includes(dados.theme_color)) problemas.push('theme_color ' + dados.theme_color + ' fora da paleta');
    if (!CORES.includes(dados.background_color)) problemas.push('background_color ' + dados.background_color + ' fora da paleta');
    if (!dados.start_url || dados.start_url.indexOf('http') === 0) problemas.push('start_url absoluto quebraria em outra base');

    const icones = Array.isArray(dados.icons) ? dados.icons : [];
    const tamanhos = { any: new Set(), maskable: new Set() };
    const usados = [];
    for (const icone of icones) {
      const propósito = String(icone.purpose || 'any');
      if (String(icone.src).indexOf('http') === 0) problemas.push('ícone absoluto: ' + icone.src);
      const resolvido = new URL(icone.src, baseDoManifesto);
      const relativo = decodeURIComponent(resolvido.pathname.replace('/leo-battlefielders/', ''));
      const arquivo = path.join(RAIZ, relativo);
      if (!fs.existsSync(arquivo)) {
        problemas.push('ícone ausente no repositório: ' + relativo);
        continue;
      }
      let png;
      try {
        png = lerPng(arquivo);
      } catch (erro) {
        problemas.push(relativo + ': PNG inválido — ' + erro.message);
        continue;
      }
      const [largura, altura] = String(icone.sizes || '').split('x').map(Number);
      if (png.largura !== largura || png.altura !== altura) {
        problemas.push(relativo + ': arquivo é ' + png.largura + '×' + png.altura + ' e o manifesto declara ' + icone.sizes);
        continue;
      }
      for (const nome of propósito.split(/\s+/)) {
        if (tamanhos[nome]) tamanhos[nome].add(largura);
      }
      usados.push(relativo + ' ' + largura + '×' + altura + ' [' + propósito + '] ' + png.bytes + ' B');
    }
    for (const exigido of [192, 512]) {
      if (!tamanhos.any.has(exigido)) problemas.push('falta ícone "any" ' + exigido + '×' + exigido);
      if (!tamanhos.maskable.has(exigido)) problemas.push('falta ícone maskable ' + exigido + '×' + exigido);
    }

    if (problemas.length) {
      for (const problema of problemas) falha(item.arquivo + ': ' + problema);
    } else {
      ok(
        item.arquivo + ' — start_url ' + inicio.href + ' · scope ' + escopo.href +
          ' · ' + usados.length + ' ícones conferidos (' + usados.join('; ') + ')'
      );
    }
  }
}

// ---------------------------------------------------------------- 2. ícones

function conferirIcones() {
  console.log('\nícones — PNG do gerador (assinatura, IHDR, CRC e pixels)');
  const esperados = [
    { arquivo: 'icones/icone-32.png', tamanho: 32 },
    { arquivo: 'icones/icone-180.png', tamanho: 180 },
    { arquivo: 'icones/icone-192.png', tamanho: 192 },
    { arquivo: 'icones/icone-512.png', tamanho: 512 },
    { arquivo: 'icones/icone-maskable-192.png', tamanho: 192 },
    { arquivo: 'icones/icone-maskable-512.png', tamanho: 512 },
  ];
  for (const item of esperados) {
    const arquivo = path.join(RAIZ, item.arquivo);
    if (!fs.existsSync(arquivo)) {
      falha(item.arquivo + ': não existe (rode node ferramentas/gerar-icones.js)');
      continue;
    }
    try {
      const png = lerPng(arquivo);
      const problemas = [];
      if (png.largura !== item.tamanho || png.altura !== item.tamanho) {
        problemas.push('IHDR diz ' + png.largura + '×' + png.altura + ', esperado ' + item.tamanho + '×' + item.tamanho);
      }
      const centro = png.pixel(Math.floor(png.largura / 2), Math.floor(png.altura * 0.55));
      const canto = png.pixel(1, 1);
      const ambar = centro[0] > 180 && centro[1] > 110 && centro[2] < 130;
      const escuro = canto[0] < 60 && canto[1] < 70 && canto[2] < 90 && canto[3] === 255;
      if (!ambar) problemas.push('centro não é âmbar: rgb(' + centro.slice(0, 3).join(',') + ')');
      if (!escuro) problemas.push('canto não é o fundo escuro opaco: rgba(' + canto.join(',') + ')');
      if (problemas.length) falha(item.arquivo + ': ' + problemas.join('; '));
      else {
        ok(
          item.arquivo + ' — ' + png.largura + '×' + png.altura + ' RGBA, ' + png.blocos + ' blocos com CRC ok, ' +
            'centro rgb(' + centro.slice(0, 3).join(',') + '), canto rgb(' + canto.slice(0, 3).join(',') + '), ' + png.bytes + ' B'
        );
      }
    } catch (erro) {
      falha(item.arquivo + ': ' + erro.message);
    }
  }

  // O gerador tem de ser determinístico: mesmos bytes em duas execuções.
  try {
    const gerador = require('../ferramentas/gerar-icones');
    const a = gerador.desenhar(64, 0.74);
    const b = gerador.desenhar(64, 0.74);
    conferir(
      a.equals(b) && a.length > 100,
      'ferramentas/gerar-icones.js — determinístico (64×64 gerado duas vezes, ' + a.length + ' B, bytes idênticos)',
      'ferramentas/gerar-icones.js — duas execuções deram bytes diferentes'
    );
  } catch (erro) {
    falha('ferramentas/gerar-icones.js não pôde ser usado: ' + erro.message);
  }
}

// ---------------------------------------------------------------- 3. service worker

function criarResposta(corpo, init) {
  const opcoes = init || {};
  const resposta = {
    corpo: String(corpo === undefined ? '' : corpo),
    status: opcoes.status === undefined ? 200 : opcoes.status,
    type: opcoes.type || 'basic',
    url: opcoes.url || '',
    headers: opcoes.headers || {},
  };
  resposta.ok = resposta.status >= 200 && resposta.status < 300;
  resposta.clone = () => criarResposta(resposta.corpo, { status: resposta.status, type: resposta.type, url: resposta.url });
  resposta.text = () => Promise.resolve(resposta.corpo);
  resposta.json = () => Promise.resolve(JSON.parse(resposta.corpo));
  return resposta;
}

// Ambiente falso compartilhado por todas as "versões" do service worker do mesmo site:
// o CacheStorage e a rede continuam os mesmos, como no browser.
function criarNavegadorFalso(site) {
  const cachesAtuais = new Map();
  const estado = { online: true, emCache: [], rede: new Map(), consultas: [] };

  const paraUrl = (entrada) => {
    const bruto = typeof entrada === 'string' ? entrada : (entrada && entrada.url) || '';
    const url = new URL(bruto, site);
    return url.origin + url.pathname;
  };

  const apiCache = (nome) => {
    if (!cachesAtuais.has(nome)) cachesAtuais.set(nome, new Map());
    const mapa = cachesAtuais.get(nome);
    return {
      _mapa: mapa,
      addAll: (urls) =>
        urls.reduce(
          (anterior, url) =>
            anterior.then(() =>
              estado.rede.has(paraUrl(url))
                ? Promise.reject(new Error('404 na rede para ' + url))
                : buscarRede(url).then((resposta) => {
                    if (!resposta.ok) throw new Error('addAll recebeu status ' + resposta.status + ' em ' + url);
                    mapa.set(paraUrl(url), resposta);
                  })
            ),
          Promise.resolve()
        ),
      put: (pedido, resposta) => {
        mapa.set(paraUrl(pedido), resposta.clone());
        return Promise.resolve();
      },
      match: (pedido) => Promise.resolve(mapa.has(paraUrl(pedido)) ? mapa.get(paraUrl(pedido)).clone() : undefined),
    };
  };

  const buscarRede = (entrada) => {
    const url = paraUrl(entrada);
    estado.consultas.push(url);
    if (!estado.online) return Promise.reject(new TypeError('Failed to fetch (offline)'));
    if (estado.rede.has(url)) return Promise.resolve(criarResposta(estado.rede.get(url), { url }));
    if (url.indexOf(site) === 0) {
      const relativo = decodeURIComponent(url.slice(site.length));
      const arquivo = path.join(RAIZ, relativo);
      if (fs.existsSync(arquivo) && fs.statSync(arquivo).isFile()) {
        return Promise.resolve(criarResposta(fs.readFileSync(arquivo, 'latin1'), { url }));
      }
    }
    return Promise.resolve(criarResposta('não encontrado', { status: 404, url }));
  };

  const caches = {
    open: (nome) => Promise.resolve(apiCache(nome)),
    keys: () => Promise.resolve([...cachesAtuais.keys()]),
    delete: (nome) => Promise.resolve(cachesAtuais.delete(nome)),
    match: (pedido) => {
      for (const mapa of cachesAtuais.values()) {
        if (mapa.has(paraUrl(pedido))) return Promise.resolve(mapa.get(paraUrl(pedido)).clone());
      }
      return Promise.resolve(undefined);
    },
  };

  return { caches, fetch: buscarRede, estado, cachesAtuais, paraUrl };
}

const FONTE_SW = () => fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');

// Instancia uma "versão" do service worker dentro do ambiente falso e coleta os handlers.
function instanciarServiceWorker(navegador, fonte) {
  const ouvintes = { install: [], activate: [], fetch: [] };
  const chamadas = { skipWaiting: 0, claim: 0 };
  const self = {
    location: { origin: new URL(SITE).origin, href: SITE + 'sw.js' },
    addEventListener: (tipo, funcao) => {
      if (ouvintes[tipo]) ouvintes[tipo].push(funcao);
    },
    skipWaiting: () => {
      chamadas.skipWaiting++;
      return Promise.resolve();
    },
    clients: {
      claim: () => {
        chamadas.claim++;
        return Promise.resolve();
      },
    },
  };
  const contexto = vm.createContext(
    {
      self,
      caches: navegador.caches,
      fetch: navegador.fetch,
      Response: function Response(corpo, init) {
        return criarResposta(corpo, init);
      },
      URL,
      Promise,
      console: { log() {}, warn() {}, error() {} },
    },
    { name: 'sw.js' }
  );
  vm.runInContext(fonte, contexto, { filename: 'sw.js' });

  const disparar = (tipo, evento) => {
    const pendentes = [];
    const eventoFalso = Object.assign({}, evento, {
      waitUntil: (promessa) => pendentes.push(Promise.resolve(promessa)),
      respondWith: (promessa) => {
        eventoFalso.resposta = promessa;
      },
    });
    for (const funcao of ouvintes[tipo]) funcao(eventoFalso);
    return Promise.all(pendentes).then(() =>
      eventoFalso.resposta === undefined ? undefined : Promise.resolve(eventoFalso.resposta)
    );
  };

  return { ouvintes, chamadas, disparar };
}

async function conferirServiceWorker() {
  console.log('\nservice worker — precache, versão nova apaga a antiga, offline e novidades.json');
  const navegador = criarNavegadorFalso(SITE);
  const v1 = instanciarServiceWorker(navegador, FONTE_SW());
  const pedido = (caminho, modo) => ({ url: new URL(caminho, SITE).href, method: 'GET', mode: modo || 'no-cors' });

  try {
    await v1.disparar('install', {});
  } catch (erro) {
    falha('sw.js: install estourou — ' + erro.message);
    return;
  }

  const nomesV1 = await navegador.caches.keys();
  if (nomesV1.length !== 1) {
    falha('sw.js: install deveria criar exatamente 1 cache, criou ' + nomesV1.length + ' (' + nomesV1.join(', ') + ')');
    return;
  }
  const nomeCacheV1 = nomesV1[0];
  if (!/-v\d+$/.test(nomeCacheV1)) falha('sw.js: nome de cache sem versão no fim: ' + nomeCacheV1);

  const precached = [...navegador.cachesAtuais.get(nomeCacheV1).keys()];
  const ausentes = precached.filter((url) => {
    const relativo = decodeURIComponent(url.slice(SITE.length));
    const arquivo = path.join(RAIZ, relativo);
    return !fs.existsSync(arquivo);
  });
  const obrigatorios = [
    SITE + 'battlefielders.html',
    SITE + 'battlefielders-3d.html',
    SITE + 'manifest.webmanifest',
    SITE + 'icones/icone-192.png',
    SITE + 'icones/icone-512.png',
  ];
  const faltando = obrigatorios.filter((url) => precached.indexOf(url) < 0);
  if (ausentes.length || faltando.length) {
    falha(
      'sw.js: precache com problema — ' + (ausentes.length ? 'URLs sem arquivo no repo: ' + ausentes.join(', ') : '') +
        (faltando.length ? ' faltam obrigatórios: ' + faltando.join(', ') : '')
    );
  } else {
    ok('sw.js: install guardou ' + precached.length + ' URLs em ' + nomeCacheV1 + ' (todas existem no repositório; inclui as 2 páginas, o manifesto e os ícones)');
  }

  if (v1.chamadas.skipWaiting !== 1) falha('sw.js: install não chamou skipWaiting()');
  else ok('sw.js: install chamou skipWaiting()');

  // --- offline: página em cache
  navegador.estado.online = false;
  const respostaOffline = await v1.disparar('fetch', { request: pedido('battlefielders-3d.html', 'navigate') });
  const doDisco = fs.readFileSync(path.join(RAIZ, 'battlefielders-3d.html'), 'latin1');
  if (!respostaOffline) falha('sw.js: fetch offline de HTML não respondeu nada');
  else if (respostaOffline.corpo !== doDisco) {
    falha('sw.js: fetch offline devolveu ' + respostaOffline.corpo.length + ' B, o arquivo tem ' + doDisco.length + ' B');
  } else {
    ok('sw.js: rede fora, battlefielders-3d.html veio do cache (' + doDisco.length + ' caracteres idênticos ao arquivo)');
  }

  const respostaIconeOffline = await v1.disparar('fetch', { request: pedido('icones/icone-192.png') });
  conferir(
    respostaIconeOffline && respostaIconeOffline.status === 200 && respostaIconeOffline.corpo.length > 0,
    'sw.js: offline, ícone 192 saiu do cache (' + (respostaIconeOffline ? respostaIconeOffline.corpo.length : 0) + ' B)',
    'sw.js: offline, ícone 192 não foi servido'
  );

  // --- novidades.json: rede primeiro (nunca notícia velha para sempre)
  navegador.estado.online = true;
  navegador.estado.rede.set(SITE + 'novidades.json', '[{"t":"primeira"}]');
  const primeira = await v1.disparar('fetch', { request: pedido('novidades.json') });
  navegador.estado.rede.set(SITE + 'novidades.json', '[{"t":"segunda"}]');
  const segunda = await v1.disparar('fetch', { request: pedido('novidades.json') });
  navegador.estado.online = false;
  const offlineNovidades = await v1.disparar('fetch', { request: pedido('novidades.json') });

  const texto = (r) => (r && r.corpo) || '';
  if (texto(primeira).indexOf('primeira') < 0) falha('sw.js: novidades.json online não veio da rede (' + texto(primeira) + ')');
  else if (texto(segunda).indexOf('segunda') < 0) falha('sw.js: novidades.json continuou servindo a versão antiga (' + texto(segunda) + ')');
  else ok('sw.js: novidades.json é rede primeiro — serviu "primeira" e depois "segunda" com a rede no ar');
  if (texto(offlineNovidades).indexOf('segunda') < 0) falha('sw.js: novidades.json offline não usou a última cópia (' + texto(offlineNovidades) + ')');
  else ok('sw.js: novidades.json offline devolveu a última cópia baixada');

  // --- three.js do unpkg: uma vez online, abre offline
  const unpkg = 'https://unpkg.com/three@0.158.0/build/three.min.js';
  navegador.estado.rede.set(unpkg, '/* three falso */');
  navegador.estado.online = true;
  await v1.disparar('fetch', { request: pedido(unpkg) });
  navegador.estado.online = false;
  const threeOffline = await v1.disparar('fetch', { request: pedido(unpkg) });
  conferir(
    threeOffline && threeOffline.corpo === '/* three falso */',
    'sw.js: three.js do unpkg guardado no primeiro acesso e servido offline',
    'sw.js: three.js não abriu offline (o 3D ficaria em tela preta)'
  );

  // --- versão 2 do sw.js: install cria cache novo, activate apaga o antigo
  const fonteV2 = FONTE_SW().replace(/const VERSAO = '\d+';/, "const VERSAO = '999';");
  if (fonteV2 === FONTE_SW()) {
    falha("sw.js: não achei \"const VERSAO = '...';\" para simular a versão seguinte");
    return;
  }
  const v2 = instanciarServiceWorker(navegador, fonteV2);
  navegador.estado.online = true;
  await v2.disparar('install', {});
  const nomesDepoisDoInstall = await navegador.caches.keys();
  const estaticosCoexistindo = nomesDepoisDoInstall.filter((nome) => /-estatico-v(1|999)$/.test(nome));
  if (estaticosCoexistindo.length !== 2) {
    falha('sw.js: as duas versões deveriam coexistir antes do activate, há ' + estaticosCoexistindo.length + ' cache(s) estático(s): ' + nomesDepoisDoInstall.join(', '));
  } else {
    ok('sw.js: install da versão 999 criou ' + estaticosCoexistindo.join(' e ') + ' sem tocar na versão antiga');
  }
  await v2.disparar('activate', {});
  const nomesDepoisDoActivate = await navegador.caches.keys();
  const sobrouAntigo = nomesDepoisDoActivate.filter((nome) => /-v1$/.test(nome));
  const novoExiste = nomesDepoisDoActivate.filter((nome) => /-v999$/.test(nome));
  if (sobrouAntigo.length) falha('sw.js: activate não apagou o cache antigo (' + sobrouAntigo.join(', ') + ')');
  else if (!novoExiste.length) falha('sw.js: activate apagou também o cache novo');
  else ok('sw.js: activate da versão 999 apagou ' + nomeCacheV1 + ' e manteve ' + novoExiste.join(', '));
  conferir(v2.chamadas.claim === 1, 'sw.js: activate chamou clients.claim()', 'sw.js: activate não chamou clients.claim()');

  // --- página nunca baixada cai numa resposta de offline legível, não num erro cru
  navegador.estado.online = false;
  const nuncaBaixada = await v2.disparar('fetch', { request: pedido('pagina-inexistente.html', 'navigate') });
  conferir(
    nuncaBaixada && nuncaBaixada.status === 503 && /SEM CONEX|Baixar|offline/i.test(nuncaBaixada.corpo),
    'sw.js: página desconhecida offline devolve a tela "sem conexão" (503)',
    'sw.js: página desconhecida offline não devolveu a tela de offline'
  );
  navegador.estado.online = true;
}

// ---------------------------------------------------------------- 4. registro nas páginas

// Roda o <script> inteiro da página no navegador falso e devolve se loop() foi alcançado.
function rodarPagina(arquivo, preparar) {
  const fonte = html.lerArquivo(path.join(RAIZ, arquivo));
  const blocos = html.extrairScripts(fonte).blocos.filter((b) => !b.externo);
  const ambiente = sandbox.criarAmbiente();
  if (preparar) preparar(ambiente.janela);

  const contexto = vm.createContext(ambiente.janela, { name: arquivo });
  try {
    vm.runInContext('globalThis.window = globalThis; globalThis.self = globalThis;', contexto);
  } catch (erro) {
    /* contexto já nasce com window/self */
  }

  const resultado = { alcancouLoop: false, excecao: null };
  for (const bloco of blocos) {
    let script;
    try {
      script = new vm.Script(html.alinharLinhas(bloco), { filename: arquivo });
    } catch (erro) {
      resultado.excecao = 'sintaxe: ' + erro.message;
      break;
    }
    try {
      script.runInContext(contexto, { timeout: 20000 });
    } catch (erro) {
      if (erro && erro[sandbox.PARAR]) {
        resultado.alcancouLoop = ambiente.controle.dentroDoLoop;
        break;
      }
      resultado.excecao = String((erro && erro.name) + ': ' + (erro && erro.message));
      break;
    }
  }
  sandbox.limparTimers(ambiente.controle);
  return resultado;
}

async function conferirRegistro() {
  console.log('\nregistro — boot inteiro das duas páginas com e sem navigator.serviceWorker');

  const rejeicoes = [];
  const aoRejeitar = (motivo) => rejeicoes.push(motivo);
  process.on('unhandledRejection', aoRejeitar);

  try {
    for (const pagina of PAGINAS) {
      // (a) EXE: file:// e nenhum service worker — o pacote só tem o game.html
      const semSw = rodarPagina(pagina);
      if (semSw.excecao) falha(pagina + ' (sem service worker): ' + semSw.excecao);
      else if (!semSw.alcancouLoop) falha(pagina + ' (sem service worker): não chegou em loop()');
      else ok(pagina + ' (sem service worker, caso EXE): loop() alcançado, nada registrado');

      // (b) suporte existe, mas a página abriu em file://
      const comFile = { chamadas: [] };
      const emFile = rodarPagina(pagina, (janela) => {
        janela.location.protocol = 'file:';
        janela.navigator.serviceWorker = {
          register: (url) => {
            comFile.chamadas.push(url);
            return Promise.resolve({ scope: url });
          },
        };
      });
      if (emFile.excecao) falha(pagina + ' (file:// com serviceWorker): ' + emFile.excecao);
      else if (!emFile.alcancouLoop) falha(pagina + ' (file:// com serviceWorker): não chegou em loop()');
      else if (comFile.chamadas.length) falha(pagina + ' (file://): registrou o service worker mesmo sem https (' + comFile.chamadas.join(', ') + ')');
      else ok(pagina + ' (file:// com serviceWorker): registro pulado de propósito, loop() alcançado');

      // (c) GitHub Pages: https + serviceWorker presente
      const comPaginas = { chamadas: [] };
      const emPaginas = rodarPagina(pagina, (janela) => {
        janela.navigator.serviceWorker = {
          register: (url) => {
            comPaginas.chamadas.push(url);
            return Promise.resolve({ scope: 'https://leogamer0511.github.io/leo-battlefielders/' });
          },
        };
      });
      if (emPaginas.excecao) falha(pagina + ' (Pages): ' + emPaginas.excecao);
      else if (!emPaginas.alcancouLoop) falha(pagina + ' (Pages): não chegou em loop()');
      else if (comPaginas.chamadas.length !== 1) {
        falha(pagina + ' (Pages): esperava 1 register, houve ' + comPaginas.chamadas.length);
      } else if (comPaginas.chamadas[0] !== 'sw.js') {
        falha(pagina + ' (Pages): registrou "' + comPaginas.chamadas[0] + '", esperado "sw.js" (relativo à página)');
      } else {
        ok(pagina + ' (Pages): register("sw.js") chamado 1×, loop() alcançado');
      }

      // (d) registro falha (http, permissão, 404 do sw.js) — o jogo não pode cair
      const comErro = rodarPagina(pagina, (janela) => {
        janela.navigator.serviceWorker = {
          register: () => Promise.reject(new Error('Registration failed - 404')),
        };
      });
      if (comErro.excecao) falha(pagina + ' (registro com erro): ' + comErro.excecao);
      else if (!comErro.alcancouLoop) falha(pagina + ' (registro com erro): não chegou em loop()');
      else ok(pagina + ' (registro recusado): falha engolida, loop() alcançado');
    }

    await new Promise((resolver) => setTimeout(resolver, 20));
    if (rejeicoes.length) {
      falha('registro: promessa rejeitada sem catch — ' + String(rejeicoes[0] && rejeicoes[0].message));
    } else {
      ok('registro: nenhuma rejeição de promessa solta quando o register falha');
    }
  } finally {
    process.removeListener('unhandledRejection', aoRejeitar);
  }
}

// ---------------------------------------------------------------- principal

async function principal() {
  console.log('PWA — manifestos, ícones, service worker e registro');
  conferirManifestos();
  conferirIcones();
  await conferirServiceWorker();
  await conferirRegistro();

  console.log('\n' + resultados.ok.length + ' ok, ' + resultados.falha.length + ' falha(s)');
  return resultados.falha.length === 0;
}

if (require.main === module) {
  principal().then((okay) => {
    if (!okay) process.exit(1);
  });
}

module.exports = { principal, lerPng, crc32 };
