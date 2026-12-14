'use strict';
// Leitor tolerante dos arquivos .html do jogo. Nada aqui depende de browser: só texto.
// Toda posição devolvida é 1-based e se refere ao arquivo .html original, para que a
// mensagem de erro aponte a linha que o Leo vê no editor.

const fs = require('fs');
const path = require('path');

const VAZIAS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);

function lerArquivo(arquivo) {
  return fs.readFileSync(arquivo, 'utf8');
}

function tabelaDeLinhas(fonte) {
  const inicios = [0];
  for (let i = 0; i < fonte.length; i++) {
    if (fonte.charCodeAt(i) === 10) inicios.push(i + 1);
  }
  return inicios;
}

// índice -> linha (1-based, conta \n como o editor conta)
function linhaDe(inicios, indice) {
  let baixo = 0;
  let alto = inicios.length - 1;
  while (baixo < alto) {
    const meio = (baixo + alto + 1) >> 1;
    if (inicios[meio] <= indice) baixo = meio;
    else alto = meio - 1;
  }
  return baixo + 1;
}

function colunaDe(inicios, indice) {
  return indice - inicios[linhaDe(inicios, indice) - 1] + 1;
}

// Recorta os blocos <script> e <style> com a linha inicial exata do texto interno.
// Um bloco sem fechamento é registrado em `incompletos` em vez de derrubar o leitor:
// quem chama decide como reportar.
function extrairBlocos(fonte, tipo) {
  const inicios = tabelaDeLinhas(fonte);
  const blocos = [];
  const incompletos = [];
  const abertura = new RegExp('<' + tipo + '\\b([^>]*)>', 'gi');
  let achado;
  while ((achado = abertura.exec(fonte))) {
    const atributos = achado[1] || '';
    const inicioTexto = achado.index + achado[0].length;
    const fechamento = fonte.toLowerCase().indexOf('</' + tipo + '>', inicioTexto);
    if (fechamento < 0) {
      incompletos.push({
        tipo,
        linha: linhaDe(inicios, achado.index),
        mensagem: 'bloco <' + tipo + '> aberto e nunca fechado',
      });
      break;
    }
    const codigo = fonte.slice(inicioTexto, fechamento);
    blocos.push({
      tipo,
      atributos: atributos.trim(),
      externo: /(^|\s)src\s*=/i.test(atributos),
      linha: linhaDe(inicios, achado.index),
      linhaTexto: linhaDe(inicios, inicioTexto),
      colunaTexto: colunaDe(inicios, inicioTexto),
      codigo,
      indiceInicio: inicioTexto,
    });
    abertura.lastIndex = fechamento + tipo.length + 3;
  }
  return { blocos, incompletos };
}

// Preenche com linhas vazias até o código começar na mesma linha do arquivo .html.
// Assim o motor do Node reporta linha:coluna do HTML, sem mapa de origem.
function alinharLinhas(bloco) {
  return '\n'.repeat(bloco.linhaTexto - 1) + bloco.codigo;
}

function extrairScripts(fonte) {
  return extrairBlocos(fonte, 'script');
}

function extrairEstilos(fonte) {
  return extrairBlocos(fonte, 'style');
}

// Todos os ids que o documento oferece, inclusive os escritos dentro de strings do
// JavaScript (innerHTML com id="..."), que também viram elemento em tempo de execução.
function idsDisponiveis(fonte) {
  const ids = new Map(); // id -> primeira linha onde aparece
  const inicios = tabelaDeLinhas(fonte);
  const re = /\bid\s*=\s*("([^"]*)"|'([^']*)')/g;
  let achado;
  while ((achado = re.exec(fonte))) {
    const id = achado[2] !== undefined ? achado[2] : achado[3];
    if (!id || !ids.has(id)) ids.set(id, linhaDe(inicios, achado.index));
  }
  return ids;
}

// Ids que o script procura por nome.
function idsProcurados(codigo, linhaTexto) {
  const procurados = [];
  const padroes = [
    /document\s*\.\s*getElementById\s*\(\s*(['"])([^'"]+)\1/g,
    /document\s*\.\s*querySelector(?:All)?\s*\(\s*(['"])#([A-Za-z][\w-]*)\1/g,
  ];
  for (const re of padroes) {
    let achado;
    while ((achado = re.exec(codigo))) {
      const antes = codigo.slice(0, achado.index);
      const linha = linhaTexto + (antes.match(/\n/g) || []).length;
      procurados.push({ id: achado[2], linha });
    }
  }
  return procurados;
}

// Estrutura de tags: pilha simples, ignorando conteúdo de <script>/<style> e comentários.
function conferirTags(fonte) {
  const inicios = tabelaDeLinhas(fonte);
  const problemas = [];
  const pilha = [];
  let i = 0;
  while (i < fonte.length) {
    const menor = fonte.indexOf('<', i);
    if (menor < 0) break;
    if (fonte.startsWith('<!--', menor)) {
      const fim = fonte.indexOf('-->', menor + 4);
      if (fim < 0) {
        problemas.push({ linha: linhaDe(inicios, menor), mensagem: 'comentário HTML aberto e nunca fechado' });
        break;
      }
      i = fim + 3;
      continue;
    }
    if (fonte.startsWith('<!', menor) || fonte.startsWith('<?', menor)) {
      const fim = fonte.indexOf('>', menor);
      if (fim < 0) break;
      i = fim + 1;
      continue;
    }
    const casou = /^<(\/?)([A-Za-z][\w:-]*)([^>]*?)(\/?)>/.exec(fonte.slice(menor, menor + 400));
    if (!casou) {
      i = menor + 1;
      continue;
    }
    const [textoTag, barra, nomeBruto, resto, autofechada] = casou;
    const nome = nomeBruto.toLowerCase();
    const linha = linhaDe(inicios, menor);
    i = menor + textoTag.length;
    if ((nome === 'script' || nome === 'style') && !barra) {
      const fim = fonte.toLowerCase().indexOf('</' + nome + '>', i);
      if (fim < 0) {
        problemas.push({ linha, mensagem: '<' + nome + '> aberto e nunca fechado' });
        break;
      }
      i = fim + nome.length + 3;
      continue;
    }
    if (barra) {
      const aberto = pilha.pop();
      if (!aberto) {
        problemas.push({ linha, mensagem: '</' + nome + '> sem abertura correspondente' });
      } else if (aberto.nome !== nome) {
        problemas.push({
          linha,
          mensagem: '</' + nome + '> fecha <' + aberto.nome + '> aberto na linha ' + aberto.linha,
        });
      }
      continue;
    }
    if (autofechada || VAZIAS.has(nome)) continue;
    pilha.push({ nome, linha });
  }
  for (const aberto of pilha) {
    problemas.push({ linha: aberto.linha, mensagem: '<' + aberto.nome + '> aberto e nunca fechado' });
  }
  return problemas;
}

function arquivosDoJogo(raiz) {
  return ['battlefielders-3d.html', 'battlefielders.html'].map((nome) => path.join(raiz, nome));
}

module.exports = {
  lerArquivo,
  tabelaDeLinhas,
  linhaDe,
  colunaDe,
  extrairBlocos,
  extrairScripts,
  extrairEstilos,
  alinharLinhas,
  idsDisponiveis,
  idsProcurados,
  conferirTags,
  arquivosDoJogo,
};
