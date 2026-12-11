# leo-battlefielders

**Battlefielders** — jogo de tiro estilo battle royale em HTML + JavaScript puro, num único arquivo. Escolha **Solo, Duplas ou Squads**, colete armas e kits médicos e seja o último time de pé!

## Como jogar

1. Baixe `battlefielders.html`
2. Abra no navegador (duplo clique)
3. Escolha o modo: **Solo** (vs 20), **Duplas** (+1 aliado) ou **Squads** (+3 aliados)

| Controle | Ação |
|---|---|
| `W` `A` `S` `D` | Mover |
| Mouse | Mirar |
| Clique (segurar) | Atirar |
| `1` `2` `3` | Trocar de arma |
| `Q` ou `E` | Usar kit médico |

## Recursos

- **Modos de jogo**: Solo, Duplas e Squads — aliados de IA lutam ao seu lado
- **5 armas** com características próprias: Pistola, Rifle, SMG, Escopeta (6 balas por tiro) e Sniper
- **Até 3 armas no inventário**, troque com as teclas `1`–`3`
- **Kits médicos**: carregue até 5 e cure 50 de vida ao longo de 2s (atirar cancela a cura)
- **Loot pelo mapa**: armas e kits espalhados; inimigos derrotados podem dropar itens
- **Minimapa** no canto inferior direito: zona, loot, aliados e inimigos
- Zona segura que encolhe em ondas, com contagem regressiva
- Obstáculos que bloqueiam movimento e balas (IA usa linha de visão para atirar)
- HUD com vida, arma, kits, abates e jogadores vivos
- Tela de fim de jogo com abates e colocação (#X de Y equipes)

## Tecnologias

- HTML5 Canvas
- JavaScript puro (sem dependências)
