'use strict';
// Ambiente falso de navegador para rodar o <script> inteiro do jogo sem browser, sem GPU e
// sem rede. Nada aqui simula gráficos: THREE, canvas, WebGL e WebAudio respondem a qualquer
// chamada com um objeto inerte, o que basta para achar erro de ordem/inicialização (a classe
// de bug que deixou a tela preta). O primeiro requestAnimationFrame aborta o boot.

const PARAR = Symbol('parar-boot');

class ParadaDoBoot extends Error {
  constructor(pilha) {
    super('boot interrompido no primeiro requestAnimationFrame');
    this[PARAR] = true;
    this.pilhaRaf = pilha;
    this.name = 'ParadaDoBoot';
  }
}

// Proxy universal: qualquer propriedade lida devolve outro nó, qualquer chamada responde,
// qualquer `new` constrói um nó. Converte para 0 em conta e '' em texto, então aritmética
// vira NaN sem estourar.
function criarNo(rotulo) {
  const alvo = function stub() {};
  const guardados = new Map();
  const filhos = new Map();
  const no = new Proxy(alvo, {
    get(_, prop) {
      if (typeof prop === 'symbol') {
        if (prop === Symbol.toPrimitive) return (dica) => (dica === 'string' ? '' : 0);
        if (prop === Symbol.iterator) return function* vazio() {};
        if (prop === Symbol.asyncIterator) return async function* vazio() {};
        if (prop === Symbol.toStringTag) return 'Stub';
        if (prop === Symbol.hasInstance) return () => false;
        return undefined;
      }
      if (prop === 'then') return undefined;
      if (prop === 'toJSON') return () => null;
      if (prop === 'valueOf') return () => 0;
      if (prop === 'toString') return () => '';
      if (prop === 'constructor') return function Stub() {};
      if (prop === 'hasOwnProperty') return () => false;
      if (guardados.has(prop)) return guardados.get(prop);
      if (prop === 'length' || prop === 'size' || prop === 'count') return 0;
      if (!filhos.has(prop)) filhos.set(prop, criarNo(rotulo + '.' + String(prop)));
      return filhos.get(prop);
    },
    set(_, prop, valor) {
      guardados.set(prop, valor);
      return true;
    },
    has() {
      return true;
    },
    deleteProperty(_, prop) {
      guardados.delete(prop);
      return true;
    },
    apply() {
      return criarNo(rotulo + '()');
    },
    construct() {
      return criarNo(rotulo + '(novo)');
    },
    defineProperty(_, prop, descritor) {
      guardados.set(prop, descritor.value);
      return true;
    },
    ownKeys() {
      return [...guardados.keys()];
    },
    getOwnPropertyDescriptor(_, prop) {
      if (guardados.has(prop)) {
        return { value: guardados.get(prop), writable: true, enumerable: true, configurable: true };
      }
      return undefined;
    },
  });
  return no;
}

function criarArmazenamento() {
  const dados = new Map();
  const api = {
    get length() {
      return dados.size;
    },
    key: (i) => [...dados.keys()][i] ?? null,
    getItem: (chave) => (dados.has(String(chave)) ? dados.get(String(chave)) : null),
    setItem: (chave, valor) => {
      dados.set(String(chave), String(valor));
    },
    removeItem: (chave) => {
      dados.delete(String(chave));
    },
    clear: () => dados.clear(),
  };
  return new Proxy(api, {
    get(alvo, prop) {
      if (prop in alvo) return alvo[prop];
      return dados.has(String(prop)) ? dados.get(String(prop)) : undefined;
    },
    set(_, prop, valor) {
      dados.set(String(prop), String(valor));
      return true;
    },
  });
}

// Elemento do DOM falso: objeto inerte com identidade estável por seletor, para que
// `document.getElementById('x') === document.getElementById('x')`.
function criarElemento(rotulo, tag) {
  const no = criarNo(rotulo);
  const guardados = new Map();
  const elemento = new Proxy(no, {
    get(alvo, prop) {
      if (prop === 'tagName' || prop === 'nodeName') return String(tag || 'DIV').toUpperCase();
      if (prop === 'classList') return listaDeClasses();
      if (prop === 'style') return guardados.get('style') || no.style;
      if (prop === 'getBoundingClientRect') {
        return () => ({ x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
      }
      if (prop === 'remove') return () => {};
      if (prop === 'appendChild' || prop === 'insertBefore' || prop === 'append') return (filho) => filho;
      if (prop === 'addEventListener' || prop === 'removeEventListener') return () => {};
      return alvo[prop];
    },
    set(alvo, prop, valor) {
      if (prop === 'style') guardados.set('style', valor);
      return (alvo[prop] = valor), true;
    },
  });
  return elemento;
}

function listaDeClasses() {
  const presentes = new Set();
  return {
    add: (...nomes) => nomes.forEach((n) => presentes.add(n)),
    remove: (...nomes) => nomes.forEach((n) => presentes.delete(n)),
    toggle: (nome, forcar) => {
      const ativo = forcar === undefined ? !presentes.has(nome) : !!forcar;
      if (ativo) presentes.add(nome);
      else presentes.delete(nome);
      return ativo;
    },
    contains: (nome) => presentes.has(nome),
    replace: (a, b) => {
      presentes.delete(a);
      presentes.add(b);
    },
    item: (i) => [...presentes][i] ?? null,
    get length() {
      return presentes.size;
    },
    get value() {
      return [...presentes].join(' ');
    },
  };
}

function criarDocumento() {
  const elementos = new Map();
  const documento = {
    readyState: 'complete',
    title: 'harness',
    cookie: '',
    hidden: false,
    visibilityState: 'visible',
    getElementById(id) {
      const chave = String(id);
      if (!elementos.has(chave)) elementos.set(chave, criarElemento('#' + chave, 'DIV'));
      return elementos.get(chave);
    },
    querySelector(seletor) {
      const chave = String(seletor);
      if (!elementos.has(chave)) elementos.set(chave, criarElemento(chave, 'DIV'));
      return elementos.get(chave);
    },
    querySelectorAll() {
      return [];
    },
    getElementsByTagName() {
      return [];
    },
    getElementsByClassName() {
      return [];
    },
    createElement: (tag) => criarElemento('<' + String(tag).toLowerCase() + '>', tag),
    createElementNS: (_ns, tag) => criarElemento('<' + String(tag).toLowerCase() + '>', tag),
    createDocumentFragment: () => criarElemento('#fragmento', 'FRAGMENT'),
    createTextNode: (texto) => {
      const no = criarElemento('#texto', '#text');
      no.textContent = String(texto);
      return no;
    },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
    hasFocus() {
      return true;
    },
    exitFullscreen() {
      return Promise.resolve();
    },
  };
  documento.documentElement = criarElemento('#documentElement', 'HTML');
  documento.body = criarElemento('#body', 'BODY');
  documento.head = criarElemento('#head', 'HEAD');
  return documento;
}

function criarPilhaDeAudio() {
  const no = criarNo('AudioContext');
  const audio = {
    state: 'running',
    sampleRate: 48000,
    currentTime: 0,
    destination: no,
    listener: no,
    createGain: () => criarNo('GainNode'),
    createBuffer: (canais, quadros) => ({
      numberOfChannels: canais || 1,
      length: quadros || 0,
      sampleRate: 48000,
      duration: 0,
      getChannelData: () => new Float32Array(quadros || 0),
    }),
    createBufferSource: () => criarNo('BufferSource'),
    createOscillator: () => criarNo('Oscillator'),
    createBiquadFilter: () => criarNo('BiquadFilter'),
    createDynamicsCompressor: () => criarNo('Compressor'),
    createStereoPanner: () => criarNo('StereoPanner'),
    createPanner: () => criarNo('Panner'),
    createConvolver: () => criarNo('Convolver'),
    createDelay: () => criarNo('Delay'),
    createWaveShaper: () => criarNo('WaveShaper'),
    decodeAudioData: () => Promise.resolve(criarNo('AudioBuffer')),
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
    close: () => Promise.resolve(),
  };
  return Object.assign(no, audio);
}

// Monta o objeto global falso. `controle` registra o que o boot fez, para o relatório.
function criarAmbiente() {
  const controle = {
    rafChamado: 0,
    pilhaRaf: '',
    dentroDoLoop: false,
    timers: new Set(),
    errosAssincronos: [],
  };

  const temporizador = (fn, ms, ...args) => {
    const t = setTimeout(fn, Math.min(Number(ms) || 0, 50), ...args);
    if (typeof t.unref === 'function') t.unref();
    controle.timers.add(t);
    return t;
  };
  const intervalo = (fn, ms, ...args) => {
    const t = setInterval(fn, Math.min(Number(ms) || 0, 50), ...args);
    if (typeof t.unref === 'function') t.unref();
    controle.timers.add(t);
    return t;
  };

  const documento = criarDocumento();
  const armazenamento = criarArmazenamento();

  const janela = {
    document: documento,
    localStorage: armazenamento,
    sessionStorage: criarArmazenamento(),
    innerWidth: 1280,
    innerHeight: 800,
    outerWidth: 1280,
    outerHeight: 800,
    devicePixelRatio: 1,
    screenX: 0,
    scrollX: 0,
    scrollY: 0,
    pageXOffset: 0,
    pageYOffset: 0,
    isSecureContext: false,
    screen: { width: 1280, height: 800, availWidth: 1280, availHeight: 800, orientation: { type: 'landscape-primary', angle: 0 } },
    navigator: {
      userAgent: 'verificar/1.0 (stub)',
      platform: 'harness',
      language: 'pt-BR',
      languages: ['pt-BR'],
      maxTouchPoints: 0,
      hardwareConcurrency: 4,
      onLine: true,
      vibrate: () => true,
      cookieEnabled: true,
      clipboard: criarNo('clipboard'),
    },
    location: {
      href: 'https://harness.local/battlefielders.html',
      origin: 'https://harness.local',
      protocol: 'https:',
      host: 'harness.local',
      hostname: 'harness.local',
      port: '',
      pathname: '/battlefielders.html',
      search: '',
      hash: '',
      reload() {},
      assign() {},
    },
    history: { pushState() {}, replaceState() {}, back() {}, length: 1 },
    matchMedia: (consulta) => ({
      matches: false,
      media: String(consulta),
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    performance,
    setTimeout: temporizador,
    setInterval: intervalo,
    clearTimeout: (t) => {
      controle.timers.delete(t);
      clearTimeout(t);
    },
    clearInterval: (t) => {
      controle.timers.delete(t);
      clearInterval(t);
    },
    requestAnimationFrame: (fn) => {
      controle.rafChamado++;
      const pilha = String(new Error('raf').stack || '');
      controle.pilhaRaf = pilha;
      controle.dentroDoLoop = /at loop\b/.test(pilha);
      throw new ParadaDoBoot(pilha);
    },
    cancelAnimationFrame() {},
    requestIdleCallback: (fn) => {
      const t = temporizador(() => fn({ didTimeout: false, timeRemaining: () => 50 }), 1);
      return t;
    },
    cancelIdleCallback() {},
    alert() {},
    confirm: () => false,
    prompt: () => null,
    open: () => null,
    close() {},
    focus() {},
    blur() {},
    postMessage() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
    btoa: (s) => Buffer.from(String(s), 'binary').toString('base64'),
    atob: (s) => Buffer.from(String(s), 'base64').toString('binary'),
    THREE: criarNo('THREE'),
    AudioContext: function AudioContext() {
      return criarPilhaDeAudio();
    },
    webkitAudioContext: function AudioContext() {
      return criarPilhaDeAudio();
    },
    Audio: function Audio() {
      return criarNo('Audio');
    },
    Image: function Image() {
      return criarNo('Image');
    },
    Option: function Option() {
      return criarNo('Option');
    },
    Blob: function Blob(partes) {
      const conteudo = (partes || []).map((p) => String(p)).join('');
      return { size: conteudo.length, type: '', text: async () => conteudo, arrayBuffer: async () => Buffer.from(conteudo) };
    },
    File: function File(partes, nome) {
      return { name: String(nome), size: 0, type: '', text: async () => (partes || []).map((p) => String(p)).join('') };
    },
    FileReader: function FileReader() {
      return Object.assign(criarNo('FileReader'), {
        readAsDataURL() {},
        readAsText() {},
        readAsArrayBuffer() {},
        addEventListener() {},
      });
    },
    FormData: function FormData() {
      return { append() {}, set() {}, get: () => null, entries: () => [][Symbol.iterator]() };
    },
    XMLHttpRequest: function XMLHttpRequest() {
      return Object.assign(criarNo('XMLHttpRequest'), { readyState: 0, open() {}, send() {}, setRequestHeader() {} });
    },
    WebSocket: function WebSocket(url) {
      return Object.assign(criarNo('WebSocket'), {
        url: String(url),
        readyState: 1,
        CONNECTING: 0,
        OPEN: 1,
        CLOSING: 2,
        CLOSED: 3,
        send() {},
        close() {},
        addEventListener() {},
      });
    },
    fetch: () => Promise.resolve({ ok: false, status: 0, statusText: 'harness', text: async () => '', json: async () => null }),
    EventSource: function EventSource() {
      return Object.assign(criarNo('EventSource'), { close() {}, addEventListener() {} });
    },
    Notification: function Notification() {
      return { close() {} };
    },
    speechSynthesis: { speak() {}, cancel() {}, getVoices: () => [] },
  };

  janela.self = janela;
  janela.top = janela;
  janela.parent = janela;
  janela.frames = janela;
  janela.window = janela;
  janela.globalThis = janela;

  const urlExtra = {
    createObjectURL: () => 'blob:harness/' + Math.random().toString(36).slice(2),
    revokeObjectURL() {},
    canParse: () => true,
  };
  const UrlFalsa = function URLfalsa(endereco, base) {
    if (!(this instanceof UrlFalsa)) return new globalThis.URL(String(endereco), base ? String(base) : undefined);
    return new globalThis.URL(String(endereco), base ? String(base) : undefined);
  };
  Object.assign(UrlFalsa, urlExtra);
  janela.URL = UrlFalsa;
  janela.URLSearchParams = globalThis.URLSearchParams;

  return { janela, controle, documento };
}

function limparTimers(controle) {
  for (const t of controle.timers) {
    clearTimeout(t);
    clearInterval(t);
  }
  controle.timers.clear();
}

module.exports = { criarAmbiente, criarNo, limparTimers, ParadaDoBoot, PARAR };
