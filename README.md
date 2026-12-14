# leo-battlefielders

![BATTLEFIELDERS](logo.jpg)

**Battlefielders** — jogo de tiro estilo battle royale em HTML + JavaScript, num único arquivo. Escolha **Solo, Duplas ou Squads**, colete armas e kits médicos e seja o último time de pé!

Disponível em duas versões:

| Versão | Arquivo | Tecnologia |
|---|---|---|
| 2D (clássica) | `battlefielders.html` | HTML5 Canvas, sem dependências |
| 3D (terceira pessoa) | `battlefielders-3d.html` | Three.js via CDN (precisa de internet) |

## Como jogar

**Opção 1 — .exe (Windows):** baixe direto da pasta [`download/`](download/) do repositório:
- [Battlefielders-2D-win64.zip](download/Battlefielders-2D-win64.zip) → versão 2D, roda **sem internet**
- [Battlefielders-3D-win64.zip](download/Battlefielders-3D-win64.zip) → versão 3D, precisa de **internet** (carrega o Three.js de CDN)

Extraia o zip e execute `Battlefielders-2D.exe` (ou `Battlefielders-3D.exe`).

**Opção 2 — jogar no navegador (link direto):**

- 🎮 [**Jogar Battlefielders 2D**](https://leogamer0511.github.io/leo-battlefielders/battlefielders.html)
- 🎮 [**Jogar Battlefielders 3D**](https://leogamer0511.github.io/leo-battlefielders/battlefielders-3d.html) recomendo versão 3d

**Opção 3 — navegador (offline):**

1. Baixe [`battlefielders.html`](battlefielders.html) (2D) ou [`battlefielders-3d.html`](battlefielders-3d.html) (3D)
2. Abra no navegador (duplo clique)
3. Escolha o modo: **Solo** (vs 20), **Duplas** (+1 aliado) ou **Squads** (+3 aliados)

| Controle | Ação |
|---|---|
| `W` `A` `S` `D` | Mover |
| Mouse | Mirar |
| Clique (segurar) | Atirar |
| `1` `2` `3` | Trocar de arma |
| `Q` ou `E` | Usar kit médico |
| `F` | Implantar parede de gel |
| `Enter` | Abrir chat (Enter envia, Esc fecha) |
| `R` | Recarregar a arma (sai munição da reserva) |
| `T` | Habilidade do personagem (muda com a skin) |
| `P` | Configurações: volume, sensibilidade da mira e gráficos |
| `Ctrl` (segure) ou `C` | Agachar (mais precisão, mais lento, alvo menor) |
| `Tab` (segure) | Placar da partida: abates, mortes e vida de cada jogador |

Essas teclas são **remapeáveis** (veja [Remapear as teclas](#️-remapear-as-teclas)); a tabela do **❔ COMO JOGAR** dentro do jogo sempre mostra as teclas atuais.

**Mira com mouse travado:** no desktop, ao clicar durante a partida o ponteiro fica travado (pointer lock) e a mira anda pelos movimentos do mouse — é o que dá sentido ao slider de **sensibilidade**. `Esc` solta o ponteiro e volta a mirar pela posição do cursor.

### Controles no celular (HUD de toque)

Em celular ou tablet o jogo monta um HUD de toque próprio (nada aparece no teclado + mouse):

| Controle | Ação |
|---|---|
| Analógico da esquerda | Mover |
| Arrastar na metade direita da tela | Mirar |
| Botão 🔥 (canto inferior direito) | Atirar (segure para rajada) |
| Botão 🪖 | Agachar (segure) |
| Botão 🩹 | Usar kit médico (mostra quantos restam) |
| Botão 🎒 | Abre o inventário/loadout: trocar de arma, kit, parede, granada, flash, drone, habilidade e pulo |

## ⚙️ Configurações (som, mira e gráficos)

O botão **⚙️ CONFIG** do lobby (ou `P` durante a partida) abre a tela de configurações. Tudo o que é preferência fica salvo numa **chave única** do `localStorage` (`bf_prefs`) e é carregado no boot — os valores antigos (`bf_som`, `bf_mapa`, `bf_modo`, `bf_ranked`) são migrados na primeira abertura.

- **Volume geral** e **volume dos efeitos**: sliders separados, com efeito imediato (o geral é o master, o de efeitos controla tiros, passos e explosões).
- **Sensibilidade da mira**: 0,2x a 3x; vale para o mouse travado e para o arraste de mira no toque.
- **Qualidade gráfica**: presets **Baixo / Médio / Alto** e **Automático**. O automático mede o FPS de verdade (1 amostra por segundo) e desce um nível depois de 2 segundos abaixo de 45 fps, sobe depois de 3 segundos acima de 56 fps e **não troca de novo por 6 s** (histerese + cooldown, para não ficar oscilando). A 3D mexe na resolução de render (`pixelRatio`) e as duas versões mexem no orçamento de efeitos e na taxa do minimapa.

## 🖥️ HUD de partida

- **Kill feed**: quem matou quem, com o ícone da arma (🎯 sniper/M82, 💥 escopeta, 🌀 minigun, 🔫 o resto), 🎯 marcando headshot e ☠️ quando a morte foi da zona. Suas mortes ficam com a borda dourada; as 5 últimas entram e cada linha some sozinha em 6 s. No online a arma vem do servidor (o cliente avisa com qual arma estava quando morreu).
- **Placar no `Tab`**: lista ordenada por abates com abates, mortes e vida, e o seu nome em destaque. No solo sai dos próprios jogadores da partida; **no online vem do servidor** (ele conta abate para o matador e morte para a vítima e publica o placar 2×/s).
- **Minimapa**: posição e **direção da mira** do próprio jogador (seta dourada), aliados em verde, oponentes em vermelho (no online inimigo só aparece perto ou durante o drone), zona segura, paredes e loot relevante (arma dourada, armadura azul). Para não pesar no celular, o mapa é desenhado num canvas escondido na cadência do preset de qualidade (`Baixo` 130 ms / `Médio` 70 ms / `Alto` 33 ms) e só copiado para a tela a cada quadro — a seta e o aro da zona continuam sendo desenhados sempre.

## ⌨️ Remapear as teclas

**⚙️ CONFIG → Teclas** lista as 15 ações principais (mover, kit, parede, habilidade, recarregar, granada, flash, drone, pular, agachar, chat e placar). Clique na tecla, **pressione a nova** e pronto — conflito com outra ação é barrado com aviso, e o ↺ volta ao padrão (por ação ou tudo).

O remapeamento é por **código físico da tecla** (`KeyW`, `Space`, …), então funciona igual em teclado **ABNT2**: nas teclas que mudam de layout (´, ç, ;) o `e.key` vira acento ou `Dead` e o atalho quebraria se dependesse dele. O padrão é `WASD` + `Q` kit + `F` parede + `R` recarregar + `T` habilidade + `G` granada + `H` flash + `J` drone + `Espaço` pular + `C` agachar + `Enter` chat + `Tab` placar; `Ctrl` continua agachando e `1/2/3`, `B`, `V`, `P` e o mouse são fixos por serem de sistema. As teclas ficam salvas em `bf_prefs.teclas`.

## 🔊 Áudio posicional

Tiros e explosões usam **WebAudio com `PannerNode`**: a atenuação vem da distância até o jogador e a direção relativa da câmera (esquerda/direita e frente/trás). Na 3D o ouvinte é a própria câmera; na 2D é a posição do jogador com a direção da mira.

O custo é fixo: existe um **pool de 8 cadeias** (`entrada → panner → ganho de efeitos`) criado uma vez e reaproveitado em rodízio — nenhum panner nasce por bala. Há um teto de 14 vozes posicionais a cada 100 ms e, com o volume de efeitos em zero, o som nem é montado.

## 🎯 Balanceamento: tabela única de armas

Todos os números de arma vivem em **`armas.js`** (fonte da verdade), usado pelas duas versões e pelo `server.js` (que valida o nome da arma e saneia o `tiro` recebido). Como cada jogo é um arquivo só, a tabela é copiada para dentro dos dois HTMLs num bloco marcado — quem mantém isso sincronizado é o script:

```bash
node ferramentas/sincronizar-armas.js          # reescreve os blocos nos dois jogos
node ferramentas/sincronizar-armas.js --check  # falha se algum bloco ficou diferente
node testes/tabela-armas.js                    # teste: tabela, curva de queda e sincronia
```

| Arma | Dano | Pellets | Cadência | Recarga | Pente / reserva | Alcance | Queda (cheio até → mínimo em) |
|---|---|---|---|---|---|---|---|
| Pistola | 14 | 1 | 300 rpm | 1,1 s | 12 / 48 | 700 | 240 → 620 px (55%) |
| Rifle | 16 | 1 | 400 rpm | 1,6 s | 25 / 100 | 1200 | 380 → 900 px (60%) |
| SMG | 9 | 1 | 720 rpm | 1,4 s | 30 / 120 | 620 | 160 → 520 px (45%) |
| Escopeta | 10 ×6 | 6 | 95 rpm | 2,2 s | 8 / 32 | 420 | 120 → 340 px (25%) |
| Escopeta Dupla | 11 ×8 | 8 | 150 rpm | 2,4 s | 2 / 24 | 380 | 110 → 300 px (20%) |
| Sniper | 70 | 1 | 52 rpm | 2,6 s | 5 / 20 | 2200 | 900 → 1600 px (75%) |
| M82 | 95 | 1 | 38 rpm | 3,2 s | 4 / 16 | 2600 | 1400 → 2200 px (80%) |
| Minigun | 11 | 1 | 1200 rpm | 3,0 s | 60 / 180 | 1000 | 300 → 800 px (50%) |

**Queda de dano:** dano cheio até `perto`, queda **linear** até uma fração mínima em `longe`, e piso nessa fração daí em diante (`fatorQueda` em `armas.js`). Headshot continua dobrando o dano já atenuado. SMG e escopetas caem rápido, sniper e M82 seguram quase tudo no longe.

**Munição e recarga:** cada arma tem pente e reserva. `R` recarrega (o HUD mostra `pente/reserva` e 🔄 durante a recarga); com o pente vazio, tentar atirar **recarrega sozinho** em vez de travar. Arma repetida no chão reabastece pente e reserva; pegar uma arma nova dá pente cheio e metade da reserva; a caixa de munição da loja enche o pente e reforça a reserva da arma na mão.

## Prévia da partida

![Partida 3D](preview-partida-3d.png)

![Partida 2D](preview-partida-2d.png)

## Versão 3D

A versão `battlefielders-3d.html` tem os mesmos modos, armas, kits, zona e minimapa da 2D, com câmera em terceira pessoa, mapa maior (2000×1200) e obstáculos em profundidade. A mira usa raycast do mouse no cenário — os controles são idênticos.

## Multiplayer online (server real)

O jogo tem um modo online de verdade com `server.js` — servidor WebSocket escrito em **Node.js puro, sem nenhuma dependência**:

```bash
node server.js          # roda na porta 8080 (ou PORT=3000 node server.js)
```

Depois, no jogo: **lobby > 🌐 JOGAR ONLINE** e informe `ws://localhost:8080` (ou `ws://SEU_IP:8080` para amigos na mesma rede).

No modo online:
- Partida **deathmatch com jogadores reais** (sem bots): sync de posição/tiros a ~15 Hz, vitima é autoridade do próprio dano
- Kill feed real, respawn em 5s, zona segura controlada e sincronizada pelo servidor (1x/s)
- Loot compartilhado: quem chega primeiro pega; itens renascem em 30s — o chão dá **arma e armadura**, o resto vem da loja
- Paredes de gel, granadas e flashbangs visíveis para todos (a parede quebra por quem atirou nela)
- **Crouch, loadout e inventário replicados**: o que você comprou na loja chega na partida, aparece no seu boneco para os outros e cada jogador vê a arma equipada e os itens que o outro ainda tem (crachá em cima do nome)
- **Chat entre jogadores**: mensagens retransmitidas pelo servidor para todos, com frases rápidas e emojis
- `Esc` sai da partida
- O online usa o layout fixo do mapa Campos Verdes (definido pelo servidor) para todos os clientes ficarem sincronizados — a escolha de mapa vale para as partidas locais

### Protocolo do WebSocket (cliente ⇄ servidor)

O servidor continua sendo Node puro, sem dependências. Toda mensagem é JSON com o campo `t`. Mensagem desconhecida é ignorada dos dois lados — cliente antigo e cliente novo convivem na mesma partida (testado: cliente da `main` no servidor novo).

| Direção | Mensagem | Quando |
|---|---|---|
| cliente → servidor | `{t:'join', nick, lo, armas, ag}` | ao entrar (o `lo` é o loadout comprado que sobrou na conta) |
| cliente → servidor | `{t:'estado', x, y, ang, hp, arma}` | ~15 Hz (só o que muda rápido) |
| cliente → servidor | `{t:'agachar', ag:1|0}` | quando agacha/levanta (não vai a cada tick) |
| cliente → servidor | `{t:'inv', k, p, g, f, d, a}` | quando o inventário muda (kits, paredes, granadas, flashes, drone, armadura) |
| cliente → servidor | `{t:'arsenal', armas:[...], slot}` | quando troca/pega arma |
| cliente → servidor | `{t:'nade', tipo:'frag'|'flash', x, y, vx, vy}` | ao lançar granada/flash |
| cliente → servidor | `{t:'tiro'} {t:'parede'} {t:'paredeFim'} {t:'pegou'} {t:'morri'} {t:'chat'}` | como já era |
| servidor → clientes | `{t:'bemvindo', v:2, id, eu, jogadores[], zona, loot}` | ao entrar: o retrato de cada jogador (ag, inv, armas, slot, lo) |
| servidor → clientes | `{t:'entrou', id, nick, x, y, hp, ag, inv, armas, slot, lo}` | quando alguém entra |
| servidor → clientes | `{t:'agachar'|'inv'|'arsenal'|'nade'}` | repasse do que o jogador mudou |
| servidor → clientes | `{t:'estado'} {t:'zona'} {t:'loot'} {t:'morri'} {t:'respawn'} {t:'parede'} {t:'paredeFim'} {t:'chat'} {t:'saiu'}` | como já era |

### Como testar o multiplayer na mão

1. `node server.js` (porta 8080) numa máquina da rede.
2. Abra o jogo em **duas janelas/anônimas** (ou dois navegadores) e entre com nicks diferentes.
3. Em cada uma: **🌐 JOGAR ONLINE** → `ws://localhost:8080` (na outra máquina use `ws://IP:8080`).
4. Compre itens na **🛒 LOJA** antes de entrar (ou já tenha loadout na conta) e entre numa partida online — o item deve aparecer no HUD no início e o contador "No loadout" deve zerar.
5. Segure `Ctrl` (ou `C`) na janela 1: o boneco da janela 2 deve encolher e mostrar 🪖 no nome.
6. Ande, pegue uma arma e troque de slot: o crachá do seu nome na janela 2 mostra a arma e os itens.
7. Jogue uma granada (`G`) e uma parede (`F`): devem aparecer na janela 2.
8. No celular: abra o jogo no navegador do telefone (mesma rede), entre online e confirme analógico, mira, 🔥, 🪖, 🩹 e 🎒.

> Como o jogo é estático, o servidor precisa rodar na sua máquina/VM (localhost, rede local ou qualquer host Node). Não dá para hospedar o servidor no GitHub Pages — só os arquivos do jogo.

## Contas e progresso no servidor

O `server.js` guarda contas de jogador num arquivo, sem nenhuma dependência nova, e as duas versões do jogo já falam com ele. O servidor é a fonte da verdade de **moeda, skins, loadout, passe e visual** — quem edita o `localStorage` não ganha nada.

**Como usar na tela de conta:**

1. Suba o servidor (`node server.js`) e abra o jogo.
2. Preencha **Nick**, **Senha** (4 a 32 caracteres) e o endereço do servidor (`ws://localhost:8080`, ou `ws://IP:porta` na rede local) e clique em **☁️ ENTRAR / CRIAR**. O mesmo botão cria a conta se o nick estiver livre e entra se já existir.
3. **🎮 JOGAR LOCAL** continua sendo o caminho sem servidor: tudo (moeda, skins, loadout) fica neste navegador, como sempre foi.
4. O token da sessão fica em `localStorage.bf_token` e o endereço em `bf_servidor`: nas próximas vezes o jogo entra sozinho. Se o servidor não responder, dá para jogar local com aviso.
5. Na primeira entrada com conta, se houver progresso local daquele nick, aparece um cartão **📦 Progresso local encontrado** com **Importar** e **Começar do zero**. A importação vale **uma vez** por conta: teto de 50.000 🪙, cosméticos do catálogo, **RP zerado** e o ranqueado só volta depois de partidas online.
6. Nick com acento, espaço ou caractere fora de `A-Z a-z 0-9 _ . -` é recusado com a dica na própria tela.

<!-- nosemgrep: javascript.lang.security.detect-insecure-websocket -->
### Recompensa de partida (F2)

Quem tem conta no servidor passa a ganhar moeda **jogando**, e quem decide é o servidor — o cliente só mostra o que voltou.

- **Online:** cada abate creditado vale **10 🪙 + 1 passe** (e **+2 RP** em partida ranqueada, se a conta for elegível). O servidor valida o par: distância plausível, o matador tem de estar vivo, no mesmo par vale 1 crédito a cada 3 s com decaimento **10 → 5 → 2 → 0** dentro de 10 min, e uma mesma vítima só rende a cada 8 s. Teto de **60 abates por hora** por conta. A mensagem `{t:'abate'}` leva o saldo novo para o cliente.
- **Ao sair da partida:** conta partida nas stats (só sessões com **60 s ou mais**), dá **+1 passe** e, em ranqueada, tira **6 RP** de quem morreu 5+ vezes sem nenhum abate.
- **Solo:** o cliente relata `{t:'partida', tipo:'solo', kills, venceu, seq}` e o servidor credita `kills × 10 + (vitória ? 100 : 0)` com **teto de 150 🪙 por dia**, **1 relato a cada 8 min** e **sem RP**. `venceu` conta para as stats, não para o ranqueado.
- **Nada duplica:** o abate só credita na primeira morte de cada vida (e o par tem janela/decaimento), e o relato do solo usa o `seq` da conta — reenviar o mesmo `seq` devolve `SEQ_ANTIGO` sem creditar, e um relato em sequência devolve `PARTIDA_RECENTE`.
- **Join transacional:** o loadout (itens e caixas de munição) só é debitado da conta quando o cliente confirma que recebeu o `bemvindo`. Se a conexão cair antes disso, os itens continuam com o jogador.

### Operação: auditoria, diagnóstico e backup (F3)

O servidor passou a ser auditável sem abrir o código.

- **Auditoria** (`dados/auditoria.log`): uma linha JSON por evento que mexe com economia ou progressão — `conta_criada`, `login`, `login_falhou`, `migracao`, `compra_skin`, `equipar_skin`, `compra_loadout`, `visual`, `passe_equipar`, `abate`, `partida_solo`, `partida_online`. Cada linha tem `t` (ms), `tipo`, `conta`, `nick`, `valor` (moedas que entraram/saíram) e `motivo` — o suficiente para responder "de onde vieram essas 5.000 🪙". É append-only e roda para `auditoria.log.1` ao passar de 4 MB. Senha e token nunca são gravados.
- **Erros** (`dados/erros.log`): o que quebrar — exceção não tratada, arquivo ilegível, violação de invariante no boot — fica registrado em disco e sobrevive ao restart. As últimas 5 mensagens aparecem em `/api/saude`.
- **Diagnóstico** (`GET /api/diagnostico`): verifica as invariantes de §5.4 — saldo não negativo e dentro do teto, `seq` válido, skins do catálogo e equipada possuída, loadout dentro do limite, `stats.v ≤ stats.p`, índice de nicks coerente, sessões apontando para contas existentes. **Aponta, não corrige**: o boot lista o que veio errado (e regrava o estado já saneado), e a rota mostra o retrato do momento. Nick duplicado é apontado e fica como está — o servidor não renomeia ninguém.
- **Backups** (`dados/backups/`): um na abertura do servidor e outro a cada 15 min, mantendo os **10 mais recentes** (`estado-AAAA-MM-DDTHH-MM-SS.json`). `GET /api/backup` cria um na hora.
- **Restauração** — sempre com o servidor parado:

```bash
node ferramentas/restaurar-backup.js                     # lista o estado atual e os backups (contas e 🪙 de cada um)
node ferramentas/restaurar-backup.js --ultimo            # restaura o backup mais novo
node ferramentas/restaurar-backup.js estado-2026-12-14T17-30-00.json
```

O script valida o backup antes de aplicar, guarda o `estado.json` atual como `estado.json.antes-de-restaurar-<timestamp>` (nada é apagado) e recusa arquivo ilegível.

- **Sinal de vida** (`GET /api/saude`): `contas`, `sessoes`, `online`, `tempo` (uptime), `arquivo` (bytes e hora do último flush), `auditoria` (bytes e linhas), `backups`, `ultimoBackup`, `errosRecentes` e `violacoes` encontradas no boot.

> **Segurança em rede:** a conta fala `ws://` (texto puro). Isso serve para `localhost`, `file://` e rede local confiável. Em rede aberta ou hospedagem pública use **`wss://`** atrás de um proxy com TLS — a partir de uma página `https://` o navegador bloqueia `ws://` (conteúdo misto) e senha/token viajariam à vista. TLS está fora do escopo desta fase (spec §12).

Com conta logada, o `join` da partida online vai com a sessão: o servidor manda o inventário montado do loadout (e as caixas de munição viram pente + reserva no cliente, pela tabela `WEAPONS` de `armas.js`). Sem conta, o online continua como visitante — nick livre, sem progresso — exatamente como antes.

```bash
node server.js                    # cria/usa ./dados/estado.json ao lado do server.js
DADOS=/caminho/minha-pasta node server.js   # dados em outro lugar (Windows: set DADOS=...)
PORT=3000 node server.js          # porta diferente
```

- **Onde ficam os dados:** `dados/estado.json` (contas, sessões e índices), com `dados/estado.json.bak` guardando a geração anterior. A pasta `dados/` está no `.gitignore` — é dado de jogador, nunca vai para o repositório. Backup = copiar a pasta com o servidor parado; restaurar = repor o `estado.json` e subir de novo.
- **Gravação segura:** cada mudança é escrita em `estado.json.tmp` e renomeada por cima do original (rename atômico), no máximo uma gravação a cada 400 ms, e um flush no `Ctrl+C`. Se `estado.json` estiver corrompido, o servidor **não apaga nada**: copia o arquivo ilegível para `estado.json.corrompido-<timestamp>`, recupera do `.bak` e, se o backup também estiver ilegível, sobe vazio avisando no console.
- **Saúde do servidor:** `GET /api/saude` devolve `{"ok":true,"versao":1,"contas":N,"online":N,"tempo":s}`.
- **Senha e sessão:** `crypto.scrypt` (N=16384, r=8, p=1) com salt por conta; o token de sessão de 32 bytes só existe em claro no cliente — no arquivo fica apenas o `sha256`. Token vale 90 dias e a conta aceita até 5 sessões simultâneas.

### Protocolo novo (aditivo — o cliente antigo ignora tudo isso)

| Direção | Mensagem | Resposta |
|---|---|---|
| cliente → servidor | `{t:'ola', v:2, cliente:'2d'\|'3d'}` | `{t:'ola', v:2, contas:true}` |
| cliente → servidor | `{t:'criar', nick, senha}` | `{t:'contaOk', token, perfil, conteudo}` ou `{t:'erro', codigo}` |
| cliente → servidor | `{t:'entrar', nick, senha}` | idem |
| cliente → servidor | `{t:'sessao', token}` | idem (login automático no boot) |
| cliente → servidor | `{t:'sair'}` | `{t:'contaSaiu'}` (revoga a sessão atual) |
| cliente → servidor | `{t:'perfil'}` | `{t:'perfil', ...perfil canônico}` |
| cliente → servidor | `{t:'loja', acao:'comprar'\|'equipar', id, seq}` | `{t:'perfil', ...}` |
| cliente → servidor | `{t:'loadout', acao:'comprar', item, seq}` | `{t:'perfil', ...}` |
| cliente → servidor | `{t:'visual', campo, valor, seq}` | `{t:'perfil', ...}` |
| cliente → servidor | `{t:'passe', acao:'equipar', tier, seq}` | `{t:'perfil', ...}` |
| cliente → servidor | `{t:'migrar', dados:{moedas, skins, loadout, stats, passPts, conq, hsT, bausT, foto}}` | `{t:'perfil', ...}` (uma vez por conta) |

O `bemvindo` de quem entra com sessão ganhou `convidado:false`, `inv` (kits/paredes/granadas/flashes/drone já montados do loadout) e `municao:{caixas, arma}`; `visual` aceita `modelo`, `cabelo`, `genero`, `oculos`, `bone` e `mochila` só com ids do catálogo do vestiário (o mesmo de `armas.js`/`ROUPAS` da versão 3D, conferido por `testes/tabelas.js`).

- `nick`: 2 a 14 caracteres, `A-Z a-z 0-9 _ . -`; único ignorando caixa e acento. `senha`: 4 a 32 caracteres.
- `seq` é um contador por conta e crescente: reenviar o mesmo `seq` devolve `SEQ_ANTIGO` sem efeito nenhum (é o que impede duplicar moeda com replay).
- `join` com sessão aberta usa o nick e o loadout da conta: o servidor monta o inventário a partir de `loadout` (kit 5, parede 3, granada 4, flash 3, drone 1), desconta o que aplicou da conta e devolve o excedente. Durante a partida o `inv` dessa conexão só pode diminuir. `join` sem sessão é visitante, exatamente como antes.
- Erros: `{t:'erro', codigo, detalhe?}` com `NICK_INVALIDO`, `NICK_OCUPADO`, `SENHA_CURTA`, `SENHA_INVALIDA`, `CREDENCIAIS`, `SESSAO_INVALIDA`, `SEM_SESSAO`, `MOEDAS_INSUFICIENTES`, `ITEM_DESCONHECIDO`, `JA_TEM`, `LIMITE_LOADOUT`, `PASSE_BLOQUEADO`, `SEQ_ANTIGO`, `RATE_LIMITE`, `MIGRACAO_USADA`, `MIGRACAO_TARDIA`.
- Freio de abuso: 5 tentativas de login por IP a cada 10 min, 10 por nick a cada hora, 5 cadastros por IP a cada hora.

### Testes

```bash
node testes/contas.js    # cadastro, login, sessão, economia, migração, restart, arquivo corrompido, rate limit e cliente antigo
node testes/tabelas.js   # preços, pontos e catálogos do vestuário do servidor não divergem dos HTMLs
```

Os dois rodam em Node puro (sem dependências), sobem um servidor de verdade em porta livre com uma pasta de dados temporária e limpam tudo no fim.

> No `.exe` também funciona: rode o servidor (`node server.js`) e informe o endereço na janelinha que abre ao clicar em 🌐 JOGAR ONLINE.

## Versão Windows (.exe)

As duas versões são empacotadas com Electron (janela própria, sem navegador):

```bash
cd desktop
npm install
npm run build
```

Os executáveis saem na pasta `dist/` (`Battlefielders-2D-win32-x64/Battlefielders-2D.exe` e `Battlefielders-3D-win32-x64/Battlefielders-3D.exe`). O build roda em qualquer sistema (Linux, macOS ou Windows) e gera o `.exe` para Windows 64 bits. O script remove automaticamente os 55 idiomas do Electron (deixando português e inglês) para deixar o pacote menor.

## Instalar no celular (PWA)

As duas páginas são instaláveis como app: abrem em tela cheia (sem barra do navegador), com ícone próprio (a coroa âmbar), e continuam abrindo **offline** depois do primeiro acesso.

**Como instalar** (precisa de **https** — o GitHub Pages serve assim, `file://` do `.exe` não tem service worker):

1. Abra a página do jogo no celular: `https://leogamer0511.github.io/leo-battlefielders/battlefielders-3d.html` (ou `.../battlefielders.html` no 2D).
2. **Android/Chrome:** menu ⋮ → **“Adicionar à tela inicial”** (ou “Instalar aplicativo”).
3. **iPhone/Safari:** botão **Compartilhar** → **“Adicionar à Tela de Início”**.

| peça | arquivo | o que faz |
|---|---|---|
| manifesto 3D | `manifest.webmanifest` | `display: standalone`, `orientation: landscape`, `start_url: ./battlefielders-3d.html` |
| manifesto 2D | `manifest-2d.webmanifest` | idem, `start_url: ./battlefielders.html` |
| service worker | `sw.js` | precache das duas páginas, manifestos e ícones; HTML e `novidades.json` em **rede primeiro** (deploy novo entra no próximo carregamento) e cache só como reserva offline |
| ícones | `icones/*.png` | 32, 180 (iPhone), 192 e 512, mais variante **maskable** |
| gerador | `ferramentas/gerar-icones.js` | redesenha os PNGs do zero (codificador PNG com o `zlib` do Node, sem dependência e sem asset externo) |

```bash
node ferramentas/gerar-icones.js   # regrava icones/*.png (saída determinística)
node verificar/pwa.js              # manifestos, PNGs, ciclo do service worker e registro
```

Os caminhos do manifesto e do `sw.js` são **relativos** (`./battlefielders-3d.html`, `scope: "./"`), então funcionam na subpasta `/leo-battlefielders/` do Pages e também em qualquer outra base. O `novidades.json` nunca fica preso no cache: enquanto houver rede, a resposta da rede é a que aparece.

## Tela principal (lobby estilo Free Fire)

As duas versões abrem com um lobby estilo Free Fire, com o **personagem no centro**:

- **Personagem animado** no meio da tela, com a skin equipada (respirando/balançando)
- **6 personagens/skins**: RAIO e FÚRIA (grátis), NEON, TÓXICA, OURO e FANTASMA (na loja) — troque com as setas ◀ ▶ ou na **🛒 LOJA**
- **Moedas 🪙**: começa com 100; ganha **+10 por abate** e **+100 por vitória** — use para comprar skins (a skin equipada aparece no jogo!)
- **Menu lateral** estilo Free Fire: LOJA, MISSÕES, PASSE e ITENS (os últimos são aperitivos — em breve!)
- **Cards de modo** à direita: Solo, Duplas e Squads (o modo escolhido fica salvo)
- **Conta sem e-mail**: entre com **nick + senha** — nick novo cria a conta na hora; senha protege o nick e é opcional
- **Multi-contas**: botão ⏏ Sair no topo do lobby para trocar de conta; cada conta tem **estatísticas próprias** (vitórias, abates, partidas)
- **Convites de clã**: convide amigos para o seu clã e aceite ou recuse convites recebidos; como as contas são locais, isso funciona entre perfis salvos no mesmo navegador/dispositivo
- Botão **INICIAR PARTIDA** e painel **COMO JOGAR** com os controles
- **Moedas e skins ficam salvos** junto com a conta (por dispositivo)
- **Passos audíveis**: andar perto do inimigo faz barulho — atenuado pela distância e com som à esquerda/direita; agachado é bem mais silencioso

> A conta fica salva no dispositivo/navegador (localStorage, senha protegida por hash) — não há servidor de contas; no modo 🌐 ONLINE seu nick da conta é usado automaticamente.

## Multimídia e "multiplayer"

- **Música rock de fundo** sintetizada em tempo real (WebAudio — guitarra com distorção, baixo, bumbo, caixa e chimbal), com botão 🔊/🔇 no canto inferior esquerdo
- **Tela de carregamento** estilo partida online: conexão ao "servidor BR #127", barra de progresso e lista de jogadores entrando
- **Simulação de multiplayer**: bots com apelidos visíveis sobre os personagens, **kill feed** com a arma de cada abate e batalhas entre outras duplas/squads acontecendo pelo mapa
- Indicador de **servidor e ping** no HUD

> A partida é local (um jogador contra bots) — os elementos de multiplayer são simulados para dar clima de partida online.

## Recursos

- **Modos de jogo**: Solo, Duplas e Squads — aliados de IA lutam ao seu lado
- **4 mapas** com visual e obstáculos próprios: Campos Verdes, Deserto, Cidade Noturna e Neve — escolha um fixo no lobby (botão 🗺️ MAPA) ou deixe em ALEATÓRIO para variar a cada partida; o nome do mapa aparece na tela no início da partida
- **Lobby de espera**: sala de partida estilo matchmaking — os slots preenchem com os jogadores entrando (contador X/N), e quando a sala enche a partida começa
- **Escolha de spawn**: antes de entrar, aparece o mapa para você clicar e escolher onde cair (ou use 🎲 PONTO ALEATÓRIO)
- **Headshot**: acertou o centro do inimigo? Dano **em dobro** com número de dano vermelho 🎯 e aviso de HEADSHOT no abate
- **8 armas** com características próprias: Pistola, Rifle, SMG, Escopeta (6 balas por tiro), Escopeta Dupla (8), Sniper, M82 e Minigun — todas com queda de dano por distância, pente/reserva e tempo de recarga próprios (tabela acima)
- **Baús lendários**: 5 baús dourados brilhando pelo mapa — abrem uma arma lendária (Sniper ou Minigun)!
- **Modo espectador**: se você morrer em Duplas/Squads, continua na partida assistindo seus aliados (a câmera segue cada um); o time inteiro caindo é game over
- **Chat com emojis**: converse com o time — no online as mensagens vão pelo servidor (relay para todos) e no offline os bots respondem e papoam sozinhos; tem frases rápidas (🛡️ Zona!, 🧪 Kit!, ⚔️ Atacar!, 🙏 Valeu!) e botões de emoji (🔥💀😂👍❤️)
- **Até 3 armas no inventário**, troque com as teclas `1`–`3`
- **Kits médicos**: carregue até 5 e cure 50 de vida ao longo de 2s (atirar cancela a cura)
- **Armaduras (loot 🛡️)**: colete pelo mapa (cristal azul) — absorve 60% do dano recebido até acabar (máx. 100); inimigos podem dropar e alguns bots já spawnam com armadura
- **Loot pelo mapa**: armas, kits e paredes de gel espalhados; inimigos derrotados podem dropar itens
- **Parede de gel**: implante cobertura instantânea com `F` — bloqueia balas e movimento, tem 150 de vida e racha até quebrar (carregue até 3)
- **Minimapa** no canto inferior direito: seta do jogador com a direção da mira, zona, loot relevante, aliados e inimigos
- Zona segura que encolhe em ondas, com contagem regressiva
- Obstáculos que bloqueiam movimento e balas (IA usa linha de visão para atirar)
- HUD com vida, arma, kits, abates e jogadores vivos
- Tela de fim de jogo com abates e colocação (#X de Y equipes)

## Testes

Sem dependências, direto no Node:

```bash
node testes/tabela-armas.js                    # tabela de armas, curva de queda e sincronia dos blocos
node ferramentas/sincronizar-armas.js --check   # só a sincronia dos blocos
```

Os testes de navegador (CDP + Edge headless, solo/online/HUD de toque nas duas versões) ficam no harness da crew.

## Tecnologias

- HTML5 Canvas (versão 2D) e Three.js/WebGL (versão 3D)
- JavaScript puro (a 3D carrega o Three.js via CDN)
- Servidor multiplayer: Node.js puro com WebSocket implementado à mão (zero dependências)
