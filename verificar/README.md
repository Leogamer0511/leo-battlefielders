# verificar/ — checagem automática das páginas do jogo

Roda em todo PR e em todo push na `main` (workflow **Verificar jogo**,
`.github/workflows/verificar.yml`). Só usa módulos internos do Node: **sem `npm install`,
sem rede, sem browser, sem GPU**. As duas páginas (`battlefielders-3d.html` e
`battlefielders.html`) são conferidas; qualquer falha derruba o job com arquivo:linha.

```bash
node verificar/verificar.js      # as três checagens, ~4 s
node verificar/boot.js           # só o boot smoke
node verificar/sintaxe.js        # só sintaxe/estrutura
node verificar/duplicadas.js     # só declaração duplicada
```

## 1. boot smoke — `boot.js`

Extrai o `<script>` inline **inteiro** de cada página e executa num navegador falso
(`lib/sandbox.js`: `document`, canvas, `THREE`, WebAudio, `localStorage`, `fetch`, `WebSocket`).
O primeiro `requestAnimationFrame` aborta a execução; a checagem passa só quando:

* a execução chegou ao `requestAnimationFrame` **de dentro de `loop()`** — nada de atalho
  por fora da função; e
* nenhuma exceção escapou até ali.

**O que pega:** erro de ordem de inicialização, como o `ReferenceError: Cannot access
'NOVIDADES' before initialization` que subiu na `main` e deixou a tela preta (função chamada
antes da declaração `let` que ela lê). Também pega `TypeError` de `undefined` no boot,
`document.getElementById(...)` que o código já usa antes da hora e qualquer exceção de
topo do escopo.

**O que não pega:** se o boot passa do primeiro quadro e quebra depois do primeiro `update()`,
e nada visual ou de áudio — cor, som e fluidez só o browser mostra. `THREE` é um stub
inerte: o teste prova o **encanamento** do boot, não o desenho.

## 2. sintaxe e estrutura — `sintaxe.js`

* Cada `<script>` inline é compilado com `new vm.Script(...)` — o mesmo parser do
  `node --check`. Erro de sintaxe ou `const` redeclarado no mesmo bloco aparecem com
  arquivo:linha:coluna e o trecho do código.
* Cada `<style>` passa por um leitor de chaves tolerante (`lib/css.js`): um `{` sem `}`,
  um `}` sozinho, comentário `/*` sem fim. Pega a regra que engoliu o resto da folha e
  derrubou o HUD.
* As tags do documento precisam abrir e fechar na ordem certa (conteúdo de `<script>` /
  `<style>` e comentários ficam fora da conta).
* Todo id que o código procura (`getElementById`, `querySelector('#...')`) precisa existir no
  documento. Exceções conscientes ficam em `IDS_DISPENSADOS`, com motivo escrito; hoje há
  uma (`btnBannerPct`, sobra do 2D protegida por `if(p)`), e ela aparece como aviso no log.

## 3. declaração duplicada — `duplicadas.js`

Tokeniza cada script (`lib/declaracoes.js`, com strings, templates, regex e comentários
tratados) e compara as declarações de **topo de escopo**: `const`, `let`, `var`, `function`,
`class`. O mesmo nome duas vezes no topo é falha, com as duas linhas na mensagem — inclusive
quando a duplicata vem de blocos `<script>` diferentes, que o browser só reclamaria em
tempo de execução.

**Por que existe separado do item 2:** quando dois PRs mexem no mesmo arquivo, um deles
redeclara um nome que o outro já tinha criado. É o jeito mais rápido de derrubar as duas
páginas de uma vez, e o erro chega no console do jogador, não no PR. Este item mostra na
revisão **quem** colidiu com **quem**.

## Como ler o log

```
  OK   battlefielders-3d.html — loop() alcançado
  FALHA battlefielders.html
    battlefielders.html:3291:14: id #btnBannerPct procurado pelo código e ausente no documento
RESUMO: 2/3 checagens ok em 3.3s — reprovadas: sintaxe e estrutura
```

As linhas são as do arquivo `.html` (o script é compilado com o mesmo número de linha do
documento), então dá para abrir direto no editor.

## Mexer nas checagens

`lib/html.js` (recorte de blocos, ids, tags), `lib/css.js` (chaves do CSS),
`lib/declaracoes.js` (tokenizador), `lib/sandbox.js` (navegador falso), `lib/reportar.js`
(formato de saída). Ao acrescentar um stub novo ao sandbox, prefira objetos inertes a
exceções: uma checagem que explode por falta de stub é pior que uma que não existe.
