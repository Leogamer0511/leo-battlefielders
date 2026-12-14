'use strict';
// Tokenizador mínimo e coletor de declarações de topo de escopo. Serve para uma pergunta só:
// o mesmo nome foi declarado com const/let/function/class duas vezes no mesmo escopo global?
// É o que derruba as duas páginas quando dois PRs mexem no mesmo arquivo.

const PALAVRAS_QUE_ABREM_EXPRESSAO = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'do', 'else',
  'yield', 'await', 'case', 'throw',
]);

const PONTUACAO_PRE_REGEX = new Set([
  '(', '{', '[', ',', ';', '=', ':', '?', '!', '&', '|', '+', '-', '*', '%', '<', '>',
  '~', '^', '=>', '...', '+=', '-=', '*=', '/=', '&=', '|=', '&&', '||', '??',
]);

const RESERVADAS = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
  'do', 'else', 'export', 'extends', 'finally', 'for', 'function', 'if', 'import', 'in',
  'instanceof', 'let', 'new', 'return', 'super', 'switch', 'this', 'throw', 'try',
  'typeof', 'var', 'void', 'while', 'with', 'yield', 'null', 'true', 'false', 'async',
  'await', 'of', 'static', 'get', 'set',
]);

function ehIdentificadorInicial(c) {
  return /[A-Za-z_$\u00a0-\uffff]/.test(c);
}

function ehIdentificadorCorpo(c) {
  return /[A-Za-z0-9_$\u00a0-\uffff]/.test(c);
}

// Fim de um literal de template, contando ${ ... } aninhados, strings e comentários dentro.
function fimDoTemplate(texto, inicio) {
  let i = inicio + 1;
  while (i < texto.length) {
    const c = texto[i];
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '`') return i + 1;
    if (c === '$' && texto[i + 1] === '{') {
      let prof = 1;
      let j = i + 2;
      while (j < texto.length && prof > 0) {
        const d = texto[j];
        if (d === '\\') {
          j += 2;
          continue;
        }
        if (d === '"' || d === "'") {
          j++;
          while (j < texto.length && texto[j] !== d && texto[j] !== '\n') j += texto[j] === '\\' ? 2 : 1;
          j++;
          continue;
        }
        if (d === '`') {
          j = fimDoTemplate(texto, j);
          continue;
        }
        if (d === '/' && texto[j + 1] === '/') {
          while (j < texto.length && texto[j] !== '\n') j++;
          continue;
        }
        if (d === '/' && texto[j + 1] === '*') {
          const fim = texto.indexOf('*/', j + 2);
          j = fim < 0 ? texto.length : fim + 2;
          continue;
        }
        if (d === '{') prof++;
        else if (d === '}') prof--;
        j++;
      }
      i = j;
      continue;
    }
    i++;
  }
  return texto.length;
}

// Tokens com linha. `nova` marca que houve quebra de linha antes do token (heurística de ASI).
function tokenizar(codigo, linhaInicial) {
  const tokens = [];
  let i = 0;
  let linha = linhaInicial;
  let nova = false;
  const ultimo = () => (tokens.length ? tokens[tokens.length - 1] : null);

  const empurrar = (tipo, valor) => {
    tokens.push({ tipo, valor, linha, nova });
    nova = false;
  };

  const cabecaDeRegex = () => {
    const t = ultimo();
    if (!t) return true;
    if (t.tipo === 'punct') return PONTUACAO_PRE_REGEX.has(t.valor);
    if (t.tipo === 'ident') return PALAVRAS_QUE_ABREM_EXPRESSAO.has(t.valor);
    return false;
  };

  while (i < codigo.length) {
    const c = codigo[i];
    if (c === '\n') {
      linha++;
      nova = true;
      i++;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      i++;
      continue;
    }
    if (c === '/' && codigo[i + 1] === '/') {
      while (i < codigo.length && codigo[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && codigo[i + 1] === '*') {
      const fim = codigo.indexOf('*/', i + 2);
      const trecho = codigo.slice(i, fim < 0 ? codigo.length : fim + 2);
      linha += (trecho.match(/\n/g) || []).length;
      if ((trecho.match(/\n/g) || []).length) nova = true;
      i = fim < 0 ? codigo.length : fim + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      const inicio = i;
      i++;
      while (i < codigo.length && codigo[i] !== c && codigo[i] !== '\n') i += codigo[i] === '\\' ? 2 : 1;
      i++;
      empurrar('string', codigo.slice(inicio, i));
      continue;
    }
    if (c === '`') {
      const inicio = i;
      const antes = linha;
      const fim = fimDoTemplate(codigo, i);
      const trecho = codigo.slice(inicio, fim);
      linha += (trecho.match(/\n/g) || []).length;
      empurrar('template', trecho);
      i = fim;
      if (linha !== antes) nova = false;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(codigo[i + 1] || ''))) {
      const inicio = i;
      i++;
      while (i < codigo.length && /[0-9A-Za-z_.]/.test(codigo[i])) i++;
      empurrar('numero', codigo.slice(inicio, i));
      continue;
    }
    if (ehIdentificadorInicial(c)) {
      const inicio = i;
      i++;
      while (i < codigo.length && ehIdentificadorCorpo(codigo[i])) i++;
      empurrar('ident', codigo.slice(inicio, i));
      continue;
    }
    if (c === '/' && cabecaDeRegex()) {
      const inicio = i;
      i++;
      let dentroDeClasse = false;
      while (i < codigo.length) {
        const d = codigo[i];
        if (d === '\\') {
          i += 2;
          continue;
        }
        if (d === '[') dentroDeClasse = true;
        else if (d === ']') dentroDeClasse = false;
        else if (d === '/' && !dentroDeClasse) break;
        else if (d === '\n') break;
        i++;
      }
      i++;
      while (i < codigo.length && /[a-z]/.test(codigo[i])) i++;
      empurrar('regex', codigo.slice(inicio, i));
      continue;
    }
    const tres = codigo.slice(i, i + 3);
    const dois = codigo.slice(i, i + 2);
    const pontuacoes3 = ['===', '!==', '...', '**=', '<<=', '>>=', '&&=', '||=', '??='];
    const pontuacoes2 = ['=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>'];
    if (pontuacoes3.includes(tres)) {
      empurrar('punct', tres);
      i += 3;
      continue;
    }
    if (pontuacoes2.includes(dois)) {
      empurrar('punct', dois);
      i += 2;
      continue;
    }
    empurrar('punct', c);
    i++;
  }
  return tokens;
}

function nomesDoPadrao(tokens, inicio) {
  const nomes = [];
  let j = inicio;
  const abre = tokens[j].valor;
  const fecha = abre === '{' ? '}' : ']';
  let prof = 0;
  for (; j < tokens.length; j++) {
    const t = tokens[j];
    if (t.tipo === 'punct') {
      if (t.valor === '{' || t.valor === '[') prof++;
      else if (t.valor === '}' || t.valor === ']') {
        prof--;
        if (prof === 0) return { nomes, proximo: j + 1 };
      }
      continue;
    }
    if (t.tipo !== 'ident' || RESERVADAS.has(t.valor)) continue;
    const proximo = tokens[j + 1];
    if (abre === '{' && proximo && proximo.tipo === 'punct' && proximo.valor === ':') continue;
    nomes.push({ nome: t.valor, linha: t.linha });
  }
  return { nomes, proximo: j, fecha };
}

// Percorre o valor de um declarador até a próxima vírgula/ponto e vírgula de topo.
function pularValor(tokens, inicio) {
  let par = 0;
  let col = 0;
  let cha = 0;
  let j = inicio;
  for (; j < tokens.length; j++) {
    const t = tokens[j];
    if (t.tipo === 'punct') {
      if (t.valor === '(') par++;
      else if (t.valor === ')') {
        if (par === 0) return j;
        par--;
      } else if (t.valor === '[') col++;
      else if (t.valor === ']') {
        if (col === 0) return j;
        col--;
      } else if (t.valor === '{') cha++;
      else if (t.valor === '}') {
        if (cha === 0) return j;
        cha--;
      } else if (!par && !col && !cha && (t.valor === ',' || t.valor === ';')) {
        return j;
      }
      continue;
    }
    if (!par && !col && !cha && t.nova && t.tipo === 'ident') {
      if (['const', 'let', 'var', 'function', 'class', 'if', 'for', 'while', 'return', 'switch', 'try', 'do', 'export', 'import'].includes(t.valor)) {
        return j;
      }
    }
  }
  return j;
}

function lerDeclaracao(tokens, inicio) {
  const nomes = [];
  let j = inicio;
  while (j < tokens.length) {
    const t = tokens[j];
    if (t.tipo === 'punct') {
      if (t.valor === '{' || t.valor === '[') {
        const padrao = nomesDoPadrao(tokens, j);
        nomes.push(...padrao.nomes);
        j = padrao.proximo;
        if (tokens[j] && tokens[j].tipo === 'punct' && tokens[j].valor === '=') j++;
        j = pularValor(tokens, j);
        continue;
      }
      if (t.valor === ',') {
        j++;
        continue;
      }
      return { nomes, proximo: j };
    }
    if (t.tipo !== 'ident') return { nomes, proximo: j };
    nomes.push({ nome: t.valor, linha: t.linha });
    j++;
    j = pularValor(tokens, j);
  }
  return { nomes, proximo: j };
}

// Declarações de topo de escopo: devolve [{nome, tipo, linha}].
function declaracoesTopo(codigo, linhaInicial) {
  const tokens = tokenizar(codigo, linhaInicial);
  const achadas = [];
  let par = 0;
  let col = 0;
  let cha = 0;

  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (t.tipo === 'punct') {
      if (t.valor === '(') par++;
      else if (t.valor === ')') par--;
      else if (t.valor === '[') col++;
      else if (t.valor === ']') col--;
      else if (t.valor === '{') cha++;
      else if (t.valor === '}') cha--;
      continue;
    }
    if (par || col || cha || t.tipo !== 'ident') continue;
    if (t.valor === 'const' || t.valor === 'let' || t.valor === 'var') {
      const anterior = tokens[k - 1];
      if (anterior && anterior.tipo === 'punct' && (anterior.valor === '.' || anterior.valor === '?.')) continue;
      const { nomes } = lerDeclaracao(tokens, k + 1);
      for (const nome of nomes) achadas.push({ nome: nome.nome, tipo: t.valor, linha: nome.linha });
      continue;
    }
    if (t.valor === 'function' || t.valor === 'class') {
      let j = k + 1;
      if (tokens[j] && tokens[j].tipo === 'punct' && tokens[j].valor === '*') j++;
      const nome = tokens[j];
      if (nome && nome.tipo === 'ident' && !RESERVADAS.has(nome.valor)) {
        achadas.push({ nome: nome.valor, tipo: t.valor, linha: nome.linha });
      }
      continue;
    }
  }
  return achadas;
}

module.exports = { tokenizar, declaracoesTopo };
