'use strict';
// Service worker do BATTLEFIELDERS (GitHub Pages: /leo-battlefielders/).
// Regras, curtas de propósito:
//   • HTML e novidades.json → rede primeiro, cache só como rede de segurança.
//     Assim um deploy novo aparece no carregamento seguinte e, quando estiver offline,
//     a última versão baixada ainda abre. O novidades.json NUNCA fica preso no cache:
//     sempre que a rede responde, a resposta nova é a que aparece.
//   • Ícones, manifestos e o three.js do unpkg → cache primeiro (são imutáveis na prática).
//   • Cache com versão no nome; ao ativar, todo cache antigo com o mesmo prefixo é apagado.

const VERSAO = '1';
const PREFIXO = 'bf-';
const CACHE_ESTATICO = PREFIXO + 'estatico-v' + VERSAO;
const CACHE_RUNTIME = PREFIXO + 'runtime-v' + VERSAO;

// Tudo aqui existe no repositório (conferido por verificar/pwa.js) e é relativo ao sw.js,
// então funciona tanto em /leo-battlefielders/ quanto em qualquer subpasta.
const PRECACHE = [
  './battlefielders-3d.html',
  './battlefielders.html',
  './manifest.webmanifest',
  './manifest-2d.webmanifest',
  './icones/icone-192.png',
  './icones/icone-512.png',
  './icones/icone-maskable-192.png',
  './icones/icone-maskable-512.png',
  './icones/icone-180.png',
  './icones/icone-32.png',
];

const ESTATICO = /\.(png|jpe?g|gif|svg|webp|ico|webmanifest|css|js|woff2?)$/i;
const NOVIDADES = /\/novidades\.json$/i;

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE_ESTATICO)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes.map((nome) =>
            nome.indexOf(PREFIXO) === 0 && nome !== CACHE_ESTATICO && nome !== CACHE_RUNTIME
              ? caches.delete(nome)
              : Promise.resolve(false)
          )
        )
      )
      .then(() => self.clients.claim())
  );
});

// Rede primeiro: a resposta da rede vence; o cache só entra se a rede falhar.
// Toda resposta boa também é guardada, para o próximo carregamento offline.
function redePrimeiro(evento) {
  return fetch(evento.request)
    .then((resposta) => {
      if (resposta && (resposta.ok || resposta.type === 'opaque')) {
        const copia = resposta.clone();
        caches
          .open(CACHE_RUNTIME)
          .then((cache) => cache.put(evento.request, copia))
          .catch(() => {});
      }
      return resposta;
    })
    .catch(() =>
      caches
        .open(CACHE_RUNTIME)
        .then((cache) => cache.match(evento.request, { ignoreSearch: true }))
        .then((guardada) => guardada || caches.match(evento.request, { ignoreSearch: true }))
        .then((guardada) => guardada || respostaOffline(evento.request))
    );
}

// Cache primeiro: só vai na rede (e guarda) quando não há cópia local.
function cachePrimeiro(evento, nomeDoCache) {
  return caches.open(nomeDoCache).then((cache) =>
    cache.match(evento.request).then((guardada) => {
      if (guardada) return guardada;
      return fetch(evento.request)
        .then((resposta) => {
          if (resposta && (resposta.ok || resposta.type === 'opaque')) {
            const copia = resposta.clone();
            cache.put(evento.request, copia).catch(() => {});
          }
          return resposta;
        })
        .catch(() => caches.match(evento.request).then((outra) => outra || respostaOffline(evento.request)));
    })
  );
}

function respostaOffline(pedido) {
  const endereco = String((pedido && pedido.url) || '');
  if (NOVIDADES.test(endereco)) {
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }
  return new Response(
    '<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><title>BATTLEFIELDERS — offline</title>' +
      '<body style="margin:0;background:#0a0f1e;color:#ffd23f;font:16px Arial,sans-serif;display:flex;' +
      'align-items:center;justify-content:center;height:100vh;text-align:center">' +
      '<div><h1 style="letter-spacing:2px">SEM CONEXÃO</h1>' +
      '<p style="color:#e8eefc">Essa página ainda não foi baixada. Abra o jogo uma vez online para poder jogar offline.</p></div>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (!pedido || pedido.method !== 'GET') return;

  let endereco;
  try {
    endereco = new URL(pedido.url);
  } catch (erro) {
    return;
  }

  const minhaOrigem = endereco.origin === self.location.origin;

  // Navegação e as páginas do jogo: rede primeiro (deploy novo entra no próximo load).
  if (minhaOrigem && (pedido.mode === 'navigate' || /\.html?$/i.test(endereco.pathname))) {
    evento.respondWith(redePrimeiro(evento));
    return;
  }

  // Novidades: rede primeiro, cache só offline. Nunca mostra notícia velha para sempre.
  if (minhaOrigem && NOVIDADES.test(endereco.pathname)) {
    evento.respondWith(redePrimeiro(evento));
    return;
  }

  // Ícones/manifestos do próprio site: cache primeiro.
  if (minhaOrigem && ESTATICO.test(endereco.pathname)) {
    evento.respondWith(cachePrimeiro(evento, CACHE_RUNTIME));
    return;
  }

  // three.js vem do unpkg.com: sem isso o 3D não abre offline depois do primeiro acesso.
  if (endereco.hostname === 'unpkg.com') {
    evento.respondWith(cachePrimeiro(evento, CACHE_RUNTIME));
  }
});
