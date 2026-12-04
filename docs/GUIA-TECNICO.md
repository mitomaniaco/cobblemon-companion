# Guia técnico do Companion Cobblemon

Este documento consolida o contexto necessário para manter o pacote portátil deste projeto. Ele descreve o código que existe, separa esse código de propostas históricas e registra os bloqueios trazidos pelo usuário. **Quando este guia e o código divergirem, o comportamento deve ser confirmado no código atual e o documento corrigido.**

## 1. Produto e escopo

O projeto original visa apoiar a progressão PvE e ginásios/encontros da campanha Radical Red no modpack All the Mons, comparando mudanças de moveset com evidências e condições declaradas. O aplicativo que existe nesta pasta é uma fatia local e deliberadamente menor; não confundir a visão de longo prazo com funcionalidades entregues.

O pacote atual é um app desktop Electron + React. Ele importa party/PC sob demanda, mostra dados observados por indivíduo, permite rascunhar uma troca de golpe sem gravá-la no jogo, oferece uma rota restrita de dano real e tem a fonte **Demonstração** (dados de exemplo que substituem o save enquanto ativa). A antiga tela "Comparação fixa" saiu do menu; a fixture offline continua coberta por testes do worker e da ponte. Não há, neste pacote, uma simulação completa de batalha, recomendação geral de build/time, IA adversária, persistência de snapshots em banco, backup automático, monitoramento/polling do save ou CLI `battle-planner`.

## 2. Stack e comandos

A fonte dos scripts é `package.json`:

| Script | Efeito |
|---|---|
| `npm run build` | Build Vite em `dist/renderer`. |
| `npm run prepare:ui-assets` | Preparação explícita de recursos visuais; acessa a rede (PokéAPI/sprites: renders do Pokémon HOME e itens; duiker101/pokemon-type-svg-icons: tipos, ambos com revisão fixada; Pokémon Showdown: categorias, sem revisão fixada, só SHA-256 na proveniência) e cria `public/{pokemon,types,categories,items}`, `src/data/species-artwork.json` e `src/data/ui-icons.json`, tudo fora do git. É opcional e não roda durante o uso normal; sem ele a interface usa ícones neutros. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm test` | Vitest (`vitest run`). Os testes de importação usam fontes sintéticas temporárias. |
| `npm run check` | Typecheck, Vitest e build, nessa ordem. |
| `npm run start` | Faz build e abre `electron/main.cjs`. O app não importa o save automaticamente; a leitura começa ao acionar **Atualizar do save**. |

O `package.json` exige Node.js **22 ou superior**. Nesta instalação Windows, os comandos documentados usam PowerShell e `npm.cmd`, por exemplo `npm.cmd run check` e `npm.cmd run start`. Prefira `npm ci` para instalar pelo lockfile.

Para executar o smoke sintético mais completo da interface Electron, a partir da raiz:

```powershell
node_modules/electron/dist/electron.exe test/electron-trainer-ui-harness.cjs
```

Esse harness isola o perfil Electron, ativa `COMPANION_RUNTIME_TEST_MODE` e `COMPANION_TRAINER_UI_TEST_MODE`, usa `test/fixtures/electron-trainer-ui-snapshot.json` e grava capturas/logs em `.runtime/diagnostics/`. Não usa o `config.json` do jogador.

## 3. Arquitetura atual

A navegação é estado React em `TrainerApp`, não um roteador de URLs. O renderer não recebe `fs`, `require` ou IPC genérico.

| Camada | Arquivos principais | Responsabilidade |
|---|---|---|
| Inicialização do renderer | `src/main.tsx`, `src/App.tsx`, `src/app/TrainerApp.tsx` | Monta React/StrictMode, shell, navegação e composição dos workspaces. |
| Sessão do treinador | `src/app/useTrainerSession.ts`, `src/app/trainer-session-model.ts` | Importação acionada pelo usuário, snapshot em memória, seleção por UUID, estado de refresh e invalidação de resultados/prévias. |
| Perfis e multi-modpack | `electron/lib/pack-registry.cjs`, `electron/lib/pack-icon.cjs`, `electron/lib/save-source.cjs`, `electron/lib/item-id.cjs`, `src/platform/pack-store.ts`, `src/app/usePackContext.ts` | Registro allowlist de modpacks (`all-the-mons` e `society-sunlit-cobblemon`), suporte a `serverRoot` e singleplayer (`instanceRoot` + `worldName`), troca de perfil persistida em `config.json`, leitura segura do ícone da instância no PrismLauncher (`instance.cfg` → `icons/`), alias bidirecional `charcoal_stick` ↔ `charcoal` e entrega dinâmica do `PackContext` para o renderer sem imports estáticos de `electron/` ou `data/` em `src/`. |
| Origem do save | `electron/accounts.cjs`, `src/app/useSaveAccounts.ts`, `src/app/account-source-model.ts` | Lista a conta configurada e entradas `usercache.json` com o mesmo nome; compara mtimes locais de party/PC, exige escolha explícita, persiste somente o UUID escolhido em `config.json` e atualiza o snapshot. IDs IPC são tokens efêmeros, não UUIDs. |
| Tipos da bridge | `src/platform/api.ts` | Contratos TypeScript de `PlayerSnapshot`, cálculo real e `window.cobblemonCompanion`. |
| Equipe e PC | `src/features/collection/CollectionWorkspace.tsx` | Listas, busca/filtros e seleção de indivíduos por UUID. |
| Ficha e troca planejada | `src/features/individual/IndividualWorkspace.tsx`, `src/domain/move-swap.ts` | Resumo, golpes, atributos/procedência e prévia estrutural de uma troca. |
| Cálculo real | `src/features/damage/`, `electron/lib/real-damage.cjs`, `electron/lib/combat-compatibility.json` | Validação no renderer e no main, formulário/manual target, catálogo e cálculo restrito via `@smogon/calc`. |
| Motor do guia | `electron/lib/guide/`, `electron/lib/calc-profile.cjs`, `electron/guide-worker.cjs`, `data/guide/` | Time de 6 por objetivo (PvE ou treinador RCT) a partir de party + PC. `guideNextGoal()` usa `campaign.json` e `progressDefeats` quando disponíveis; sem progresso legível, mantém a sugestão pelo nível da party. O time é escolhido pela cobertura de adversários; no empate vale o valor do time (peso de cada adversário pelo quanto do pool perde para ele, bônus de segunda resposta às ameaças, de pivô e de Speed), depois a recomendação anterior e a pontuação. Cada confronto traz `holds` ("segura": o membro entra na troca, leva o maior acerto do adversário e ainda vence no pior caso, com empate de Speed perdendo) e `faster`; adversário com metade ou mais do pool perdendo para ele é `dangerous` ("ameaça"); `tips` são dicas de Will-O-Wisp, Thunder Wave e Protect/Detect que o membro já conhece. |
| Plano de batalha | `electron/lib/guide/battle-plan.cjs`, `electron/guide-worker.cjs` | Plano contra um treinador RCT singles (IPC `companion:battle-plan-build`): respondedor e golpe por adversário, dano mínimo/máximo nos dois sentidos, ordem de ação e riscos declarados (Sturdy, Custap, cura, bolsa × maxItemUses, IA). Dupla vira `fora-do-escopo`. Forma do adversário (aspects do RCT), clima, terreno e Intimidate de habilidade de entrada e itens alternativos (pior caso entre os catalogados) são modelados; item só de Mega/Z ou fora do catálogo, habilidade de entrada não modelada (Trace, Imposter, Neutralizing Gas, Seed Sower), natureza, espécie ou golpe de dano fora do catálogo bloqueiam só aquele confronto, com o motivo; se só parte das alternativas de item está fora do adaptador o confronto sai `parcial`. O lead é o respondedor do primeiro adversário; com ele bloqueado não há sugestão. Não estima chance de resultado. |
| Plano de evoluções | `electron/lib/guide/evolution-plan.cjs`, `data/guide/evolutions.json` | Por membro do time (IPC `companion:evolution-plan-build`): próximas evoluções, requisitos legíveis (só nível, natureza e golpes conhecidos podem estar cumpridos; amizade, item, horário, bioma e troca são "não verificado"), alcance no level cap (`levelCap` nulo = alcance não verificado) e golpes por nível que atrasam, somem ou chegam antes ao evoluir. Forma regional usa as evoluções e os golpes da própria forma (`data/guide/forms.json`, `electron/lib/guide/forms.cjs`); forma desconhecida ou forma sem dados no jogo fica bloqueada com o motivo. |
| Plano de capturas | `electron/lib/guide/capture-plan.cjs`, `data/spawns/` | Para cada lacuna do time (adversário que ninguém vence), IPC `companion:capture-plan-build`: primeiro quem já está no PC ou na party fora do time e cobre a lacuna; depois espécies com spawn natural conhecido que vencem o adversário (IVs 15, EVs 0, Hardy, golpes por nível até o nível de captura), com biomas legíveis, condições, faixa de nível, bucket, liberação por nível do primeiro Pokémon da party e requisito Pika Star regional vindo de `GuideProgress.pikaStar` (`true` = cumprido, `false` = pendente, `null`/ausente = não verificado). Lendários e míticos não são recomendados. |
| Plano de treino | `electron/lib/guide/training-plan.cjs`, `data/guide/ev-yields.json` | Por membro do time (IPC `companion:training-plan-build`): nível-alvo (nunca acima do level cap informado; sem cap, "cap não determinado" e nenhum alvo), golpes por nível no caminho e EVs por papel (252 por atributo, 510 no total; EV desconhecido deixa o plano "não determinado"). As espécies que rendem EV vêm de `ev-yields.json` e dos dados do jogo; os atalhos de item/vitamina ficam em `ev-shortcuts.ts`. |
| Level cap no guia | `electron/lib/guide/engine.cjs`, `battle-plan.cjs` | `levelCap` em `GuideRequest` e `BattlePlanRequest`. Fato (rctmod 0.18.1, `TrainerMob#canBattleAgainst`): o treinador só luta se o maior nível da **party** for <= cap; acima disso ele manda guardar no PC. Objetivo de treinador com cap conhecido tira do time quem passa do cap (`excluded`: "acima do level cap (N)") e avisa dos demais na party; cap ausente avisa que não foi considerado; PvE geral não aplica o cap. |
| Shiny e aspectos | `electron/player-import.cjs` | `PlayerIndividual.shiny` vem do byte `Shiny` do NBT (1 = shiny, 0 = normal; outro valor ou ausência = `null`). `aspects` vem de `Features`: só features de bandeira (`galarian`, `alolan`, `hisuian`, `paldean`, `punk_form`...) com valor 1 viram aspectos; contadores (`blocks_traveled`, `dynamax_level`) e texto (`spawn_bucket`) ficam de fora; `Features` ausente = `null`. Features de escolha com valor de texto que formem aspecto (por exemplo `flower=red`) ainda não são lidas. |
| Demonstração | `electron/lib/demo-source.cjs`, `data/demo/`, `electron/main.cjs` (`dataSource`), `src/app/TrainerApp.tsx` (selo e saída) | Fonte de dados de exemplo no processo principal, pelo mesmo caminho de snapshot e progresso do save. Enquanto ativa, nada é lido do save. |
| Fixture offline | `src/domain/compare-flow.ts`, `electron/worker.cjs`, `electron/lib/offline-adapter.cjs`, `test/fixtures/offline-companion-snapshot.json` | Comparação Pikachu/Floatzel em worker, sem tela própria; exercitada por Vitest e pelas chamadas de ponte dos harnesses. |
| Primitivos e estilo | `src/ui/`, `src/ui/global.css`, `src/ui/tokens.css` | Componentes acessíveis compartilhados e estilos/tokens. |
| Processo principal Electron | `electron/main.cjs`, `electron/preload.cjs`, `electron/player-import.cjs`, `electron/lib/nbt.cjs` | Janela, protocolo local, IPC, leitura NBT e validações do lado confiável. |
| Build/recursos | `vite.config.ts`, `index.html`, `scripts/prepare-ui-assets.mjs`, `src/data/species-artwork.json` | Build da UI e preparação local opcional de ilustrações. |

`electron/lib/preflight-contracts.cjs` e `compare-evidence.cjs` fazem parte do adaptador da fixture offline. Isso não transforma essa fixture em análise da party real nem em simulador de batalha. A fonte Demonstração não usa esses arquivos.

## 4. Processo Electron e fronteiras de confiança

`electron/main.cjs` registra o protocolo local `cobblemon://app`, cria a `BrowserWindow` e instala handlers IPC. A janela usa `nodeIntegration: false`, `contextIsolation: true` e `sandbox: true`; janelas externas são negadas. O processo principal valida remetente, frame principal e origem `cobblemon://app` antes de aceitar os handlers.

`electron/preload.cjs` expõe uma allowlist pequena com `readPlayerSnapshot()`, `readGuideProgress()`, `onProgressChanged(callback)`, operações de conta e cálculos/planos do guia. Progresso tem IPC e watcher separados do snapshot: mudanças em stats do RCT/advancements não disparam refresh da party/PC. Listagem não recebe argumentos; a troca aceita apenas um token opaco recente. Não adicione API de filesystem, `send/invoke` genérico ou execução de caminhos/código entregues pelo renderer.

Há dois caminhos de cálculo distintos:

1. A fixture offline usa `utilityProcess` (`electron/worker.cjs`) e a fixture fixa; o main aplica timeout, cancelamento e descarte de respostas `stale`. A fonte Demonstração não passa pelo worker: o main devolve os dados de `data/demo/`.
2. O cálculo real passa pelo handler de dano do main, que lê novamente o snapshot atual antes de chamar `calculateRealDamage`. A resposta depende de seleção/UUID e hashes ainda válidos.

**Fonte de dados.** O processo principal guarda `dataSource` (`'save'` ou `'demo'`) só em memória; começa em `save` e não é persistido, então fechar o app volta ao save. O renderer troca a fonte por `companion:set-data-source` (`setDataSource` no preload), que aceita apenas `save` ou `demo`. Enquanto `demo` está ativa:
- snapshot e progresso vêm de `loadDemoSnapshot()` e `loadDemoProgress()` (`electron/lib/demo-source.cjs`, arquivos em `data/demo/`), e a skin do jogador não é buscada;
- listar e escolher conta do save recusam com "Indisponível na demonstração";
- o monitor do save é parado e a preferência de auto-refresh é guardada para voltar com o save;
- montagens do guia em andamento terminam com erro, e um push tardio de snapshot do save é ignorado no renderer.

## 5. Captura local party/PC

### Fluxo

1. A pessoa aciona **Atualizar do save**.
2. A bridge chama `companion:read-player-snapshot` sem argumentos.
3. `electron/player-import.cjs` lê a configuração privada da instalação, resolve `serverRoot`, interpreta `server.properties` para localizar o mundo e procura os arquivos Cobblemon de party/PC daquele jogador.
4. `electron/lib/nbt.cjs` interpreta NBT gzip ou bruto; o importador normaliza os indivíduos para `PlayerSnapshot` v2.
5. O resultado fica em memória na sessão do app. Um refresh invalida snapshot/seleção/prévia anteriores antes de publicar o novo estado.

A configuração lista perfis por modpack (`activeProfileId` + `profiles`), cada um com `serverRoot` ou `instanceRoot`/`worldName`, `packId` e `playerUuid`; o formato antigo, só com `serverRoot` e `playerUuid` na raiz, continua aceito. Há um `config.example.json` genérico. **O `config.json` real é privado e nunca deve aparecer em logs, handoffs públicos ou mensagens.** Nenhum valor dessa configuração foi lido nesta documentação.

### Escolha explícita da conta

Ao abrir, o main lê `usercache.json` e lista apenas a conta já configurada e entradas com o mesmo nome (comparação sem distinção de maiúsculas/minúsculas). Para cada uma, consulta somente os mtimes dos arquivos de party e PC sob o mundo configurado; não importa os dados dos outros jogadores. O renderer recebe nome, datas, flags e tokens aleatórios temporários, nunca UUIDs nem caminhos. Entradas sem arquivo local aparecem desabilitadas. A UI alerta para nomes duplicados e para party mais recente, mas mantém a seleção configurada até a pessoa escolher outra.

Uma escolha explícita valida novamente a entrada e a existência de arquivos, persiste o UUID no `config.json` local de forma atômica, renova a leitura da party/PC e invalida os dados da sessão anterior. Isso altera somente a configuração local; nenhum save de Minecraft é escrito. Erros apresentados não incluem paths, UUIDs ou conteúdo da configuração.

### Propriedades do snapshot

`src/platform/api.ts` define `PlayerSnapshot` v2 e `PlayerIndividual`. Cada indivíduo tem UUID, espécie, forma, nível, localização, golpes equipados/aprendidos e fatos observados. `battleStats` separa IVs base, overrides de Hyper Training e EVs. Um fato de stat é `known` com valor e procedência ou `unknown/not-captured`; ausência não vira zero nem stat derivado.

- `MoveSet` é a lista equipada; `BenchedMoves` é a lista aprendida/disponível observada no indivíduo. Um learnset de espécie não prova desbloqueio individual.
- `equippedMovesKnown` e `learnedMovesKnown` distinguem lista conhecida vazia de dado não capturado.
- A chave operacional de seleção é o UUID, não a espécie; indivíduos da mesma espécie podem ter estado diferente.
- IDs namespaced são preservados literalmente. O contrato não converte namespace/forma por adivinhação.
- `consistency: "best-effort"` e hashes indicam observações das fontes, não uma transação atômica nem uma garantia de que o mundo não mudou após a leitura.

### Segurança da leitura

O importador usa limites de tamanho, hashes SHA-256 e rechecagem de metadata/hash das fontes; rejeita mudanças durante leitura. A resolução valida que os caminhos canônicos permaneçam dentro do servidor/mundo configurado. O parser limita tamanho/profundidade e rejeita truncamento, bytes extras e chaves duplicadas. A captura é local e read-only: não grava no save, não envia comandos ao servidor, não executa scripts/mods, não envia o snapshot pela rede e não persiste snapshot em banco.

## 6. Workspaces

### Guia (tela inicial)

`src/features/guide/` (lazy, como o Dano). A bridge oferece `readGuideProgress()` e `onProgressChanged()` separadamente do snapshot; o plano de capturas consulta o progresso ao ser solicitado para avaliar Pika Star, sem misturá-lo à captura party/PC. No backend, `guideNextGoal()` escolhe a primeira etapa pendente da série selecionada cujos requisitos estão cumpridos, devolve todos os dados de etapa/variantes sem desempatar variantes ambíguas e preserva o fallback `basis: 'nível'` sem progresso suficiente. O time de 6 continua montado por `buildGuide`; `setAutoRefresh` monitora party/PC e progresso sem cruzar as notificações.

A abertura do Guia é o `TrainerCard` (`TrainerCard.tsx`), que substitui o antigo painel de progresso, a barra de objetivo e o seletor de campanha. Peças do cartão (a disposição está no parágrafo seguinte): o jogador (rosto da skin via `usePlayerAvatar`/`readPlayerAvatar()`, level cap com a origem do valor, `LevelCapField`, insígnias dos líderes e selos Pika Star), o próximo desafio ou o desafio escolhido (retrato da skin RCT em `trainerPortraitPath`, equipe e “Como encontrar” de `guideTrainerDetail()` por `useTrainerDetails`, com `spawn-model.ts` traduzindo as tags de bioma; variantes ambíguas viram o grupo de rádio “Equipe A/B…”) e a trilha cronológica da campanha (ou a busca livre). `SegmentedControl` “Objetivo do guia” alterna Campanha, Busca livre e PvE geral. Os retratos vêm de `npm run prepare:trainer-portraits` (fora do git); sem eles o `TrainerFace` mostra a Poké Ball.

Disposição do `TrainerCard`: com o Guia a partir de 1100 px (container `guia-workspace`), o cartão ocupa exatamente a altura visível (`.stage` com `container-type: size`; a unidade `--u` é uma `@property` de comprimento derivada de `cqh`/`cqw` e todo tamanho interno é `calc(n * var(--u))`) em três colunas: campanha e busca livre = [Sua equipe | Pokémon selecionado (`TeamDetail`) | adversário e “Quem responde a cada um”]; PvE = [painel do jogador | Sua equipe | Pokémon selecionado]. A barra superior traz o pill do Treinador (CAP editável, insígnias achatadas com `TypeIcon`, ★ Pika Star), a faixa abaixo traz a trilha de etapas ou a busca. Abaixo de 1100 px o cartão tem altura natural e empilha as colunas. Cada golpe do detalhe mostra a descrição (`data/guide/texts.json`) e a faixa de dano contra os adversários (`GuideMatchup.damage`, % do HP, HP cheio, sem crítico); os atributos base vêm do dex de exibição (`speciesBaseStats`).

As ferramentas do guia ficam num dock no rodapé do Trainer Card (`Tabs` “Ferramentas do guia”: Equipe, Golpes, Plano de batalha, Evoluir e treinar e Capturas; Equipe é o corpo de três colunas e as demais trocam o corpo por um `ToolFrame` com a seção da ferramenta; o time recomendado e os detalhes do membro selecionado — golpes, item, a faixa de dano por golpe, “Vale adquirir” e, na coluna do adversário, quem responde a cada Pokémon dele (com a lista de confrontos do membro no diálogo “Ver detalhes”) — com o golpe que sai — ficam dentro do Trainer Card); a aba ativa fica em `TrainerApp` e cada ferramenta calcula sozinha ao abrir a aba (uma vez por resultado do guia; os botões das seções servem para recalcular, cancelar e tentar de novo). Com um líder como objetivo e o time montado, a aba Plano de batalha chama `buildBattlePlan` (cancelável, com skeleton e progresso) com os golpes avaliados e o item de cada membro do guia (`BattlePlanSection`, estado em `useBattlePlan`). O plano mostra a sugestão de lead, os riscos do treinador (bolsa × `maxItemUses`, IA não modelada) e, por adversário: itens possíveis (todas as alternativas, nunca uma escolhida), respondedor e golpe, dano dado e recebido (HP e %), quem age primeiro (com “Ordem incerta” quando prioridade ou Custap podem inverter) e riscos. Confronto bloqueado mostra o motivo e nenhum número; treinador em dupla mostra “Batalha em dupla, fora do escopo.”. Hipóteses e limites ficam visíveis junto do plano; o texto não promete vitória. O plano é descartado quando o time do guia muda (objetivo, save ou recálculo).

O Guia é uma página única: em janela larga (≥ 1100 px) o `.workspace` é só o Trainer Card e não rola; em janela estreita o cartão empilha e a página rola. Nada fica abaixo do cartão. O que antes ficava lá (resumo “Time de N contra M adversários”, “Fora do time pelo level cap”, “Acima do level cap”, “O time mudou desde a última montagem”, “Exclusões, hipóteses e limites”, lista de treinadores indisponível, objetivo não sugerido, falha e cancelamento da montagem, e o convite “Atualizar do save” sem captura) vive no diálogo “Avisos do guia”, aberto pelo botão “Avisos” da barra do cartão (`TrainerCard` recebe `notices: {count, tone, body, building}`; ponto âmbar com aviso de level cap ou mudança no time, vermelho sem captura ou com falha do guia). `GuideWorkspace` monta o corpo (`GuideNotices`) e mantém o cálculo da ferramenta ativa ao abrir a aba, que roda mesmo com o diálogo fechado. A montagem em andamento aparece como barra fina indeterminada (`role="progressbar"`, “Montando o time”) na borda superior do cartão.

### Perspectiva da equipe e capturas (PvE)

O PvE geral (`TeamOutlookView`) usa a party atual: seis linhas com vitórias hoje, cadeia de evolução e golpe ideal, cobertura da faixa e a troca pelo PC; o cálculo vem de `outlook.cjs` e fica em cache. Com menos de 6 na party, as vagas são completadas com quem mais ajuda do PC (`fromPc: true`, rótulo “do PC”); `covered` conta só a party, e uma captura sugerida ocupa a vaga sem tirar ninguém (`replaces: null`). A aba Capturas ranqueia “Crescem com você” e “Já chegam fortes”, mostra a linha evolutiva, a troca contra o membro substituído, onde aparece e a cobertura; clicar numa lacuna do PvE abre a aba. A aba única “Evoluir e treinar” reúne trilha, pinos, trocas de golpe e treino por atributo, com fontes de EV e atalhos de item/vitamina.

### Equipe/PC e ficha

A coleção mantém seleção por UUID. A ficha individual é uma folha única (faixa, golpes, atributos e tipos), exibindo valores desconhecidos em vez de preencher. Um refresh remove o estado derivado antigo imediatamente; falha de leitura não deve deixar análise/prévia de outro snapshot aparentando estar atual.

### Prévia de troca

`src/domain/move-swap.ts` faz uma operação estrutural: seleciona um slot equipado e um golpe observado em `learnedMoves` do mesmo indivíduo; a prévia substitui só esse slot e preserva os outros. Ela não ensina nem equipa nada no jogo. O botão `Abrir cálculo de dano` abre direto o cálculo contextual com o mesmo indivíduo/UUID, sem caixa de confirmação; não equivale a recomendar que a troca seja feita.

### Imagem do Pokémon

`PokemonArtwork` resolve a imagem em `src/ui/artwork.ts` (`resolveArtwork(manifest, index, speciesId, formId, isShiny)`), com o manifesto de `prepare:ui-assets` (`shinyPath` por espécie e `forms[chave].{artworkPath, shinyPath}`; a chave da forma são os aspectos em minúsculas, ordenados e unidos por `+`). Ordem: espécie exata → nome normalizado (`mrmime` × `mr-mime`). Forma alternativa usa a arte da própria forma (`data-artwork="form"`); sem ela, ou se desconhecida, mostra a forma normal **marcada** (selo "!" e legenda "Sem arte da forma: forma normal", `base-form`). Indivíduo shiny usa a arte shiny da mesma variante (selo de brilho e legenda "Ilustração shiny", `data-shiny="shiny"`); sem arte shiny mostra a normal marcada "Sem arte shiny" (`shiny-missing`), nunca a shiny de outra variante nem outra espécie. O `shiny` do indivíduo vem de `PlayerIndividual.shiny` (importação do save; `null`/ausente = não shiny). Sem arte nenhuma, o placeholder mostra o nome derivado do id (3 letras no slot do PC) e mantém `role="img"` "Imagem indisponível". O relatório de cobertura é `npm run artwork:report`.

### Dano real

O indivíduo selecionado é o atacante; a tela tem três colunas: seu time (escolhe quem ataca), o confronto com a tabela dos golpes comparados e os ajustes do alvo. O cálculo compara o golpe equipado escolhido com um golpe aprendido compatível ainda não equipado. Atributos, natureza e habilidade vêm da captura; IV desconhecido, EV desconhecido, item fora do catálogo compatível ou campos inválidos bloqueiam; um item segurado do catálogo entra no cálculo. `heldItem: null` é desconhecido (o importador não prova ausência de item): a UI diz “Item não registrado no save” e a confirmação do atacante do checklist passa a exigir atestar que o Pokémon está sem item (Issue #75). O alvo é um perfil manual completo, não é lido da batalha; “Treino dele” (Fraco 0/0, Comum 15/0, Perfeito 31/0) preenche IV/EV e “Ajustar à mão” mantém os campos detalhados. O formulário exige cinco confirmações porque versão e estado do combate não são detectados automaticamente.

O adaptador valida novamente, em processo confiável, fontes, UUID, IDs, nível, natureza, habilidade, IV/EV, EV total e premissas. A tabela mostra o dano em porcentagem do HP com barra, além do HP exato; antes das confirmações, o lugar do dano diz “Confirme a batalha ao lado”. Ele não estima precisão, crítico, efeitos secundários, nocaute, adversário, turnos futuros, ranking ou recomendação.

### Demonstração

Abre-se por Ajuda ou pelo atalho "Abrir demonstração" do estado sem save e do alerta de leitura. Enquanto está ativa, o cabeçalho mostra o selo "Demonstração · dados de exemplo" e o botão "Sair da demonstração". O app inteiro (Guia, Equipe, PC, Dano e Ajuda) usa `data/demo/snapshot.json` (mundo "Mundo de demonstração") e `data/demo/progress.json`, com as vitórias de Brock, Archer e Terry no RCT; o level cap 27 é derivado pela regra do RCT. Nada é lido do save ou do `config.json`, e nada é gravado nem enviado. Recarregar a janela mantém a demonstração; fechar o app não.

### Fixture offline (sem tela)

A antiga tela "Comparação fixa" saiu do menu, mas a fixture Pikachu/Floatzel continua no worker e nos testes de Vitest (`compare-flow`, `offline-adapter`). O harness de UI e o harness de runtime chamam a ponte `calculate` diretamente e conferem resultado 36/50, cancelamento, resposta `stale` e falha do worker. O resultado não deve ser usado como prova do estado atual do save ou de uma batalha real.

## 7. Catálogo e limites de compatibilidade

Revisão ativa: `cobblemon-1.7.3-showdown-16-smogon-calc-0.11.0-v15`. O adaptador é `real-damage-adapter-v13`, com `@smogon/calc` 0.11.0/Gen 9 e fingerprints documentados em `docs/preflight/IMPORTACAO-PARTY.md`.

O catálogo atualmente tem **1007 espécies (158 formas alternativas), 501 golpes diretos (320 da lista-base revisada em `data/compat/base-moves.json` + 181 derivados pelo gerador), 285 habilidades, 485 itens segurados e 25 naturezas**. IDs aceitos são explícitos; só forma normal é liberada na rota de dano real, enquanto formas alternativas catalogadas funcionam no guia. As espécies são derivadas por `npm run catalog:generate -- --instance <pasta com mods/> [--write]` (scripts/generate-compat-catalog.mjs, regras puras em scripts/lib/compat-catalog.mjs) e registradas em `data/compat/manifest.json`; um teste garante que o catálogo é exatamente o derivado do manifesto. Gardevoir normal está incluído: `Synchronize` e `Telepathy` são aceitas; `Trace` permanece bloqueada porque copiar a habilidade do alvo não faz parte do estado modelado.
No JSON, golpes, habilidades e naturezas têm uma chave `cobblemon:` e outra sem namespace para cada entrada canônica; a contagem bruta de chaves é 1002/570/50, mas a cobertura é de 501/285/25 entradas, respectivamente.

O bloqueio “fora do catálogo” significa que o mapeamento não foi validado; não prova que a espécie não exista no jogo. Para uma espécie entrar, os dados da forma normal precisam ser idênticos aos do @smogon/calc e nenhum outro provedor (mods, datapacks) pode alterá-los; o motivo de cada exclusão está no gerador e em `docs/preflight/IMPORTACAO-PARTY.md`. Não libere IDs à mão nem em massa a partir do dataset genérico do calc: rode o gerador. Limites: o gerador lê uma instalação (cliente) e não detecta lógica em tempo de execução; confira o servidor rodando-o na pasta dele.

Também são excluídos golpes/habilidades que dependem de histórico, estado, forma ou efeitos não capturados. A relação vigente e suas razões estão em `docs/preflight/IMPORTACAO-PARTY.md`; revise-a junto do catálogo e do adaptador ao alterar cobertura. Remover bloqueios só para fazer o formulário avançar pode produzir dano incorreto.

## 8. Dados locais, privacidade e recursos gerados

- `config.json` e os arquivos party/PC do servidor contêm informações privadas. Não ler, publicar, copiar para fixtures, imprimir valores ou anexar em relatórios sem autorização explícita.
- `.runtime/` contém perfis Electron, logs e screenshots locais; pode revelar dados. Não distribua nem use como corpus de documentação. As imagens citadas abaixo são da fixture sintética.
- `dist/`, `node_modules/`, `.runtime/` e saídas/manifests de artwork não pertencem ao pacote mínimo; confira `.gitignore`/`HANDOFF.md` antes de copiar uma instalação.
- `npm run prepare:ui-assets` é a exceção intencional de rede: baixa artefatos quando executado manualmente (revisões fixadas, exceto os ícones de categoria do Pokémon Showdown, cuja URL não é versionada; o SHA-256 de cada um fica em `public/pokemon/provenance.json`). O app não busca artwork a cada uso.
- Não há banco SQLite implementado no app portátil, embora decisões/propostas antigas mencionem essa arquitetura.

## 9. Testes e risco de cada harness

| Comando/arquivo | Fonte exercitada | Regra para agentes |
|---|---|---|
| `npm.cmd run check` | Typecheck, testes Vitest com fixtures e build. | Smoke padrão após mudança relevante; não importa o save real. |
| `node_modules/electron/dist/electron.exe test/electron-trainer-ui-harness.cjs` | Fixture `electron-trainer-ui-snapshot.json`; modo UI/runtime de teste e perfil isolado. Também exercita a Demonstração (`exerciseDemoSource`) com espião de `fs`: leitura fora das raízes permitidas ou de config, save, `usercache`, `playerdata` ou `.dat` é registrada como violação. | Smoke Electron sintético recomendado para a interface/fluxos. Grava somente artefatos de diagnóstico local em `.runtime/`. |
| `node_modules/electron/dist/electron.exe test/electron-runtime-harness.cjs` | Ponte `calculate` e worker da fixture offline: resultado 36/50, cancelamento, `stale` e falha. | Não abre tela nem aciona o refresh do save; confirme o código se o cenário mudar. |
| `test/electron-player-import-harness.cjs` | Chama `readPlayerSnapshotFromConfig()` e aciona refresh da instalação real. | **Lê `config.json` e party/PC atuais. Não executar sem autorização explícita.** |
| `test/electron-real-damage-harness.cjs` | Abre a UI normal, aciona refresh e calcula com um indivíduo compatível do snapshot local. | **Também lê o save/configuração atuais. Não executar sem autorização explícita.** Prefira o harness UI sintético. |
| `run-medium-check.cmd` / `test/electron-medium-launcher.cjs` | Verifica token de integridade e dispara o harness de importação acima. | **Medium não foi aprovado. Não executar sem autorização explícita; pode ler save real e criar logs/screenshots.** |
| `test/player-import.test.js`, `test/real-damage.test.js`, `test/damage-model.test.ts`, `test/move-swap.test.ts`, `test/trainer-session.test.ts`, `test/compare-flow.test.ts`, `test/offline-adapter.test.js` | Parser/importador com fontes sintéticas, domínio, estado e adaptadores. | Base normal para regressões; não substitui o smoke Electron. |

Antes de executar qualquer outro arquivo `electron-*-harness.cjs`, confira se o código define modo de fixture ou chama o importador real. O nome “harness” não garante isolamento.

## 10. Estado verificado e continuação

### Evidência disponível

- `npm run check` passa com 565 testes e build Vite na `main` (a7eac29, 05/10/2026). Quando este guia foi escrito, eram 46 testes.
- Nesta continuação, `node_modules/electron/dist/electron.exe test/electron-trainer-ui-harness.cjs` passou todos os fluxos sintéticos do `TrainerApp`: prévia de troca, demo isolada, cálculo de Gardevoir normal/Synchronize, invalidação por refresh e layouts 1440/1200/800 CSS px e 200% de zoom.
- O mesmo harness agora verifica 1186×852 CSS px: depois de marcar a primeira confirmação do dano, o formulário continua visível e o cálculo completa. Capturas sintéticas locais foram inspecionadas em `.runtime/diagnostics/trainer-ui-DCFyK0/`, incluindo `damage-default-viewport.png` e `gardevoir-damage-result.png`. O diretório é ignorado e não deve ser tratado como artefato portátil.
- Nenhum `config.json` nem save real foi lido nesta continuação. Não há aprovação Medium. O bundle principal do renderer tem ~601 KB (Issue #76; era ~913 KB). O dex de exibição (`virtual:display-dex`, só espécies do Cobblemon, sem itens) e o catálogo `combat-compatibility.json` são carregados por `await import()` em `src/domain/dex.ts` e `catalog-labels.ts`, em chunks próprios (~129 KB e ~158 KB); por isso `build.target` é `es2022`. O Vite ainda avisa acima de 500 KB, sem falhar o build.

### Bloqueios atuais solicitados pelo usuário

1. **Tela vazia depois de marcar uma caixa (Issue #10):** a captura enviada mostra a área do renderer vazia, mas não contém stacktrace. O teste sintético na largura reportada não reproduz a falha. Hipótese não verificada: uma exceção de renderização desmonta a árvore React e deixa a janela vazia. Desde a Issue #19 existe `AppErrorBoundary`, que substitui a janela vazia por uma tela com diagnóstico sanitizado (sem caminhos locais, UUIDs ou hashes) e botão de cópia; ela também captura erros síncronos globais com objeto de erro e ignora ruídos sem objeto, como o aviso do `ResizeObserver`. O defeito real segue aberto e não deve ser declarado resolvido: se voltar, peça ao usuário o texto da tela de erro e o rótulo exato da caixa, sem solicitar `config.json`/save. Se a janela continuar vazia sem a tela de erro, a causa está fora do React.
2. **Cobertura completa de Pokémon:** o usuário pediu “tudo completo”. Espécies: resolvido pelo gerador (841). Golpes: a lista-base revisada (320) mais os golpes de dano que o gerador deriva por regra estrutural (81; Physical/Special, alvo simples, sem multi-hit, dano fixo, OHKO, autodestruição, crítico garantido, Z/Max/LGPE nem callbacks, presentes no calc e idênticos nos outros pacotes). Imunidade de tipo aparece como 0–0 HP. Habilidades seguem no conjunto revisado (285); os demais golpes de dano do Showdown estão fora (nos dados, os 320 têm alvo `normal` e nenhum tem `critRatio`, multi-hit, dano fixo, OHKO ou autodestruição; os de fora incluem alvo `any`, golpes em área e callbacks de potência) e ampliar isso é uma decisão de escopo separada, com revisão de mecânica por categoria (Issue aberta).
3. **Batalha completa:** se “completo” significar turnos e não apenas catálogo do dano direto, isso é expansão de produto: requer estado de batalha, itens, status, clima/terreno, boosts, precisão/crítico, efeitos secundários, mudanças de forma/tipo, ordem de ação, múltiplas ações e evidência dos callbacks/scripts do servidor. O app atual não implementa essa simulação.
4. **Medium:** permanece explicitamente não aprovado; não converter smoke do host em aprovação de integridade.

Definição conservadora para continuar sem enganar: fechar primeiro a cobertura verificável do ambiente real mantendo o contrato explícito de dano direto; tratar simulação turno-a-turno como projeto separado, salvo nova decisão explícita do usuário.

## 11. Mapa da documentação existente

| Documento | Uso correto |
|---|---|
| `README.md` | Visão do app portátil e comandos de uso. |
| `HANDOFF.md` (raiz) | Instalação/cópia, limites e evidências do pacote portátil. |
| `docs/README.md` | Índice geral, estado resumido e mapa de arquitetura. |
| `docs/preflight/IMPORTACAO-PARTY.md` | Fonte documental mais atual para snapshot, cálculo real, catálogo, exclusões e prova. |
| `docs/VALIDACAO.md`, `docs/preflight/PRONTIDAO.md` | Protocolos e evidências datadas; não confundir resultados históricos com aprovação atual. |
| `CHANGELOG.md` | Alterações do pacote por revisão. |
| `docs/PLANO.md`, `docs/DECISOES.md`, `docs/HANDOFF.md`, `docs/preflight/TROCA-SELECIONADO.md` | Contexto/propostas históricas. Conferir implementação atual antes de usar itens como requisito vigente. `DECISOES.md` inclui propostas como SQLite que não existem no app portátil. |
| `docs/CAPTURA-DADOS-EFETIVOS.md`, `docs/PROVA-COMPATIBILIDADE.md`, relatórios `docs/preflight/*` | Evidências de laboratório/propostas de coleta. Não provam que toda mecânica de um servidor atual esteja capturada. Algumas referências apontam para arquivos/workspaces que não vêm neste pacote. |
| `docs/GUIA-TECNICO.md` | Este manual consolidado para novos agentes. |
| `CLAUDE.md` | Instruções de entrada e limites que Claude deve ler antes do trabalho. |

A documentação do workspace histórico pode mencionar `battle-planner/`, `experiments/` ou `AGENTS.md`. A raiz portátil não contém necessariamente esses caminhos; o próprio `docs/README.md` avisa para não executar comandos desses relatórios como se fossem comandos do app.

## Dados do guia de progressão

`data/guide/learnsets.json`, `evolutions.json`, `forms.json`, `trainers.json` e `texts.json` (PP base, precisão e descrições em português de golpes e habilidades, do `pt_br.json` e do Showdown embutidos no JAR do Cobblemon) são gerados por `npm run guide-data:generate -- --instance <pasta com mods/> [--write]` (scripts/generate-guide-data.mjs; regras puras em scripts/lib/guide-data.mjs; leitura de JARs compartilhada com o gerador do catálogo em scripts/lib/jar.mjs). Sem `--write` o comando só confere se os arquivos versionados batem. `forms.json` guarda, por espécie e `FormId` do save (nome da forma em minúsculas sem pontuação), as evoluções da forma e o learnset próprio (`null` = herda o da espécie); cada evolução tem `toFormId`, a forma do destino pelos `aspects` do resultado. Learnsets e evoluções vêm do JSON de espécie do Cobblemon com os provedores aplicados na mesma ordem do catálogo (`species_additions` acrescentam golpes e evoluções); `legacy:` e `special:` entram em `tutor`, `form_change:` é ignorado e o único `0:` da fonte (vaporeon) vira nível 1. Treinadores vêm de `data/<ns>/trainers/*.json` nos JARs com `rct` no nome; `heldItem` é a lista de alternativas da fonte (nunca um item escolhido); cada treinador traz também `ai`, `battleRules.maxItemUses`, `bag` e `mob` (`type`, `signatureItem`, `optional`, ou `null` sem arquivo de mob). Arquivos de `kubejs/data/<ns>/` sobrepõem o mesmo caminho dos JARs e acrescentam treinadores e séries (`source.jar` = `kubejs/data`); grupos de `requiredDefeats` vazios (`[[]]`) são descartados. O gerador lê `kubejs/data` a partir de `--instance`; `format` é `singles` quando `battleFormat` não existe (padrão `GEN_9_SINGLES` em `TrainerTeam` do rctmod) e `unknown` só para valor presente e não reconhecido. `series.json` vem de `data/rctmod/series/*.json` (metadados) e `mobs/trainers/**` (`series`, `requiredDefeats`, `type`, `optional`): `requires` é uma lista de grupos "qualquer um de" e `order` é uma ordenação topológica; membros `via: "group:<nome>"` vêm de `mobs/trainers/groups/` por prefixo de id (inferido, não confirmado no código do mod). A precisão (`accuracy`, lida por `moveText()` em `src/features/guide/texts.ts`) vem do `accuracy` do Showdown: número 1–100, ou `null` quando o Showdown traz `true` (golpe que nunca erra), nenhum valor, ou o golpe não está no arquivo; a tela deve mostrar "—" para `null`, nunca 0. A rota `ovo` das sugestões "a adquirir" vem da lista `egg` de `learnsets.json`; quando o golpe tem mais de uma rota vale a primeira em nível, TM, tutor, ovo.

## Dados de spawn e captura

`data/spawns/spawn-pools.json`, `biomes.json` e `capture-rules.json` são gerados por `npm run spawn-data:generate -- --instance <pasta com mods/> [--write]` (scripts/generate-spawn-data.mjs; regras puras em scripts/lib/spawn-data.mjs). Só lê dados do jogo, nunca saves. Precedência de `spawn_pool_world`: JAR do Cobblemon, demais JARs em ordem alfabética, `kubejs/data/` (mesmo `ns:caminho` substitui), e por fim as pools que `kubejs/server_scripts/Tweaks/disable_mons.js` troca por `spawns: []` (remoções). `capture-rules.json` extrai de `catch_restrictions.js` o teto 15 sem líder e os rótulos de advancement.

`capture-plan-build` recebe `pikaStar: Record<GuideProgressRegion, boolean | null>` na requisição validada pelo main; o renderer lê `GuideProgress` ao solicitar o plano, e o worker encaminha o mesmo objeto ao planejador. Cada candidato tem um único requisito Pika Star com regiões unidas por `ou`: fica `cumprido` se qualquer região for `true`, `pendente` apenas se todas forem `false`, e `não verificado` caso contrário (incluindo valor `null` ou ausente). Isso não altera a elegibilidade/cálculo nem a regra independente de nível.

`data/guide/campaign.json` agrupa treinadores em etapas: os irmãos de `requiredDefeats` são variantes; sorteios ponderados permanecem `ambiguous`. `electron/lib/progress.cjs` lê somente o NBT gzip `data/rctmod.player.<uuid>.stat.dat` (`currentSeries`, `currentSeriesCompleted`, `completedSeries`, `progressDefeats`) e `advancements/<uuid>.json`, com limites, SHA-256, leitura estável e contenção no mundo. `victoryCounts` preserva o mapa `progressDefeats`; `defeated` contém somente IDs com contagem positiva. O level cap não vem do save: deriva da regra RCT e do `capBefore` da fronteira da campanha. Advancement regional ausente em JSON válido = `false`; arquivo ausente/ilegível ou entrada inválida = `null`. O bridge expõe `readGuideProgress()` e notificações separadas do snapshot.

## Cobertura de arte (Issue #130)

`npm run artwork:report [-- --manifest <species-artwork.json> --public <pasta public> --json <saida> --strict]` lista, para o universo que a UI mostra (catálogo, guia, evoluções, capturas e adversários), as espécies e formas sem arte e a causa. Lê só dados versionados e, se existirem, os artefatos de `npm run prepare:ui-assets` (fora do git). Fonte de arte: só o PokéAPI/HOME por número da dex nacional. Os JARs do modpack (Cobblemon, CCC, Mega Showdown, allthemons) trazem apenas texturas de modelo 3D (atlas UV em `assets/cobblemon/textures/pokemon/<dex>_<slug>/`), que não servem como retrato, e nenhum JAR traz retrato 2D por espécie (varredura de PNG com nome de sprite/ícone/retrato). `data/guide/artwork-sources.json` (gerado por `guide-data:generate`) liga cada slug do Cobblemon ao número da dex e às formas declaradas. Achado: 39 espécies (`mrmime`, `tapukoko`, `hooh`, `nidoranf`, `ironhands`...) ficavam sem arte porque o CSV do PokéAPI usa identifiers com hífen; `prepare:ui-assets` agora cria o alias `cobblemon:<slug>` apontando para a arte do mesmo número. Exceções restantes, sem fonte local: 47 formas declaradas (regionais etc.) e 41 aspectos que não são forma (gênero, item/feature); a UI deve usar a arte da espécie base **marcada** como tal ou o placeholder.

Shiny e formas alternativas (Issue #139): `prepare:ui-assets` baixa também o render shiny de cada espécie (`public/pokemon/shiny/<dex>.png`) e as formas que o PokéAPI/HOME tem (`public/pokemon/forms/<id>.png` e `forms/shiny/<id>.png`), resolvendo aspectos do Cobblemon para ids de Pokémon do PokéAPI (`pokemon.csv` na mesma revisão fixada; `scripts/lib/artwork-forms.mjs`). O manifesto `species-artwork.json` ganha `shinyPath` e `forms` por espécie: `forms["<aspectos ordenados com +>"] = {pokemonId, artworkPath, shinyPath}`; aspecto sem entrada em `forms` não tem forma no PokéAPI (formas de mod, gênero, item/feature) e o frontend deve usar a arte da espécie **marcada** como sem arte da forma. `artwork:report` agora lista também `shiny-sem-fonte`, `forma-sem-fonte` e `forma-shiny-sem-fonte`. Na execução de 05/10/2026: 1025 espécies com normal e shiny; 365 formas (declaradas + observadas nos adversários), 212 com arte e 152 sem fonte.

Level cap por etapa (Issue #127): cada etapa de `campaign.json` traz `capBefore` e `capAfter`, calculados só com dados do mod pela regra de `LevelUtils.levelCap` (bytecode do rctmod 0.18.1-beta): `trainerLevel(T) = max(min(100, max(0, nívelMáximoDoTime + relativeLevelCap)), max trainerLevel dos requiredDefeats)` e `cap = max(initialLevelCap, min trainerLevel dos próximos)`, 100 sem próximo. `initialLevelCap`/`relativeLevelCap` vêm da série (nenhuma série empacotada define) ou de `config/rctmod-server.toml` da instância (15 e 0; `levelCapRule` registra a origem; nenhum mob define `relativeLevelCap`). `capBefore` = só os pré-requisitos transitivos da etapa vencidos; `capAfter` = mais a própria etapa; etapas paralelas não vencidas (ex.: os outros da Elite 4) entram na fronteira e baixam o cap. Opcional segue `TrainerNode.isOptional` (irmão ou pré-requisito opcional também torna opcional). `null` + `capUnknownReason` quando falta o time de algum treinador relevante.
