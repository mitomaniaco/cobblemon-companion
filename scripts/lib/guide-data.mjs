// Regras puras do gerador de dados do guia (sem I/O). Entradas são os JSON de espécie/treinador do jogo.

const withNamespace = (id) => (id.includes(':') ? id : `cobblemon:${id}`);
const unique = (values) => [...new Set(values)];

/** Aplica, na ordem dos provedores, arquivos de espécie (substituem) e species_additions (acrescentam golpes e evoluções). */
export function mergeSpecies(baseSpecies, providers) {
  const merged = structuredClone(baseSpecies);
  for (const provider of providers) {
    for (const [slug, json] of Object.entries(provider.species)) {
      if (Object.hasOwn(merged, slug)) merged[slug] = structuredClone(json);
    }
    for (const {target, json} of provider.additions) {
      const species = merged[target];
      if (!species) continue;
      if (Array.isArray(json.moves)) species.moves = unique([...(species.moves ?? []), ...json.moves]);
      if (Array.isArray(json.evolutions)) {
        const known = new Set((species.evolutions ?? []).map((evolution) => evolution.id));
        species.evolutions = [...(species.evolutions ?? []), ...json.evolutions.filter((evolution) => !known.has(evolution.id))];
      }
    }
  }
  return merged;
}

export function deriveLearnset(moves) {
  const result = {levelUp: [], tm: [], tutor: [], egg: []};
  for (const entry of moves ?? []) {
    const separator = entry.indexOf(':');
    const prefix = entry.slice(0, separator);
    const moveId = `cobblemon:${entry.slice(separator + 1)}`;
    if (/^\d+$/.test(prefix))
      result.levelUp.push({level: Math.max(1, Number(prefix)), moveId}); // a fonte tem um "0:" isolado (vaporeon); vira nível 1;
    else if (prefix === 'tm') result.tm.push(moveId);
    else if (prefix === 'egg') result.egg.push(moveId);
    else if (prefix === 'form_change')
      continue; // golpe trocado por mudança de forma, não aprendido
    else if (prefix === 'tutor' || prefix === 'legacy' || prefix === 'special') result.tutor.push(moveId);
    else throw new Error(`prefixo de golpe desconhecido: ${entry}`);
  }
  result.tm = unique(result.tm);
  result.tutor = unique(result.tutor);
  result.egg = unique(result.egg);
  return result;
}

const describe = (object) =>
  Object.entries(object)
    .filter(([key]) => key !== 'variant')
    .map(([key, value]) => `${key}=${typeof value === 'object' ? JSON.stringify(value) : value}`)
    .join(',');

/** FormId do save: nome da forma em minúsculas sem pontuação (`Hisui` → `hisui`, `Pa'u` → `pau`). */
export function formIdOf(name) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const EV_YIELD_STATS = Object.freeze({
  hp: 'hp',
  attack: 'atk',
  defence: 'def',
  defense: 'def',
  special_attack: 'spa',
  special_defence: 'spd',
  special_defense: 'spd',
  speed: 'spe',
});

/**
 * EV que a espécie rende ao ser derrotada, nas chaves do app (`hp, atk, def, spa, spd, spe`), só com o que é
 * maior que zero. Sem `evYield` no JSON da espécie o resultado é `{}`, nunca zeros inventados.
 */
export function deriveEvYield(speciesJson) {
  const output = {};
  const raw = speciesJson?.evYield;
  if (!raw || typeof raw !== 'object') return output;
  for (const [key, value] of Object.entries(raw)) {
    const stat = EV_YIELD_STATS[key];
    if (stat && Number.isFinite(value) && value > 0) output[stat] = value;
  }
  return output;
}

/** Forma do alvo cuja lista de aspects está contida nos da evolução (a mais específica vence); sem aspects ou sem forma, `normal`. */
function resultFormId(aspects, targetSpecies) {
  if (aspects.length === 0) return 'normal';
  let best = null;
  for (const form of targetSpecies?.forms ?? []) {
    const own = form.aspects ?? [];
    if (own.length === 0 || !own.every((aspect) => aspects.includes(aspect))) continue;
    if (!best || own.length > best.aspects.length) best = form;
  }
  return best ? formIdOf(best.name) : 'normal';
}

export function deriveEvolutions(evolutions, species) {
  return (evolutions ?? []).map((evolution) => {
    const parts = [];
    if (evolution.requiredContext) parts.push(`requiredContext=${evolution.requiredContext}`);
    for (const requirement of evolution.requirements ?? []) parts.push(`${requirement.variant}(${describe(requirement)})`);
    const [target, ...aspects] = evolution.result.split(' ');
    const targetSlug = target.replace(/^[^:]+:/, '');
    return {
      to: withNamespace(target),
      toFormId: resultFormId(aspects, species?.[targetSlug]),
      method: evolution.variant,
      requirement: parts.join('; '),
    };
  });
}

/** Evoluções e golpes próprios de cada forma declarada; `learnset: null` = a forma herda os golpes da espécie. */
export function deriveForms(speciesJson, species) {
  const forms = {};
  for (const form of speciesJson.forms ?? []) {
    const id = formIdOf(form.name);
    if (id === 'normal' || Object.hasOwn(forms, id)) continue;
    forms[id] = {
      evolutions: deriveEvolutions(form.evolutions ?? speciesJson.evolutions, species),
      learnset: Array.isArray(form.moves) ? deriveLearnset(form.moves) : null,
    };
  }
  return forms;
}

const FORMATS = {GEN_9_SINGLES: 'singles', GEN_9_DOUBLES: 'doubles'};
const BATTLE_TYPES = {singles: 'singles', single: 'singles', doubles: 'doubles', double: 'doubles'};
const STAT_ALIASES = Object.freeze({
  hp: 'hp',
  atk: 'atk',
  attack: 'atk',
  def: 'def',
  defence: 'def',
  defense: 'def',
  spa: 'spa',
  special_attack: 'spa',
  spd: 'spd',
  special_defence: 'spd',
  special_defense: 'spd',
  spe: 'spe',
  speed: 'spe',
});
const REGIONAL_ASPECT_ALIASES = Object.freeze({
  alola: 'alolan',
  galar: 'galarian',
  hisui: 'hisuian',
  paldea: 'paldean',
});
const COSMETIC_ASPECT_EXACT = new Set(['male', 'female', 'genderless', 'shiny', 'milkable', 'natural-trim', 'whiteflower']);
const COSMETIC_ASPECT_PATTERN =
  /^(?:netherite-coating|magikarp-jump|cream|decoration|flower|tatsugiri-texture|maushold-family)-|^letter-[a-z]$/;

function prettifyId(id) {
  return String(id)
    .replace(/^[^:]+:/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/** Normaliza chaves de IV/EV do RCT 0.12.1 (`attack`, `defence`, `special_attack`...) para o formato canônico (`atk`, `def`, `spa`...). */
function normalizeTrainerStats(stats) {
  if (!stats || typeof stats !== 'object') return null;
  const output = {};
  for (const [key, value] of Object.entries(stats)) {
    const mapped = STAT_ALIASES[key] ?? key;
    output[mapped] = value;
  }
  return output;
}

/** Remove aspectos puramente cosméticos (gênero, shiny, decorações) que não correspondem a nenhuma forma declarada da espécie. */
function normalizeTrainerAspects(rawAspects, speciesJson, hasSpeciesContext) {
  const aspects = Array.isArray(rawAspects) ? rawAspects : [];
  if (!hasSpeciesContext || aspects.length === 0) return aspects;
  const declared = new Set((speciesJson?.forms ?? []).flatMap((form) => form.aspects ?? []));
  const cleaned = [];
  for (const raw of aspects) {
    if (typeof raw !== 'string' || raw.length === 0) continue;
    let value = raw;
    if (!declared.has(value) && Object.hasOwn(REGIONAL_ASPECT_ALIASES, value) && declared.has(REGIONAL_ASPECT_ALIASES[value])) {
      value = REGIONAL_ASPECT_ALIASES[value];
    }
    const isCosmetic = COSMETIC_ASPECT_EXACT.has(value) || COSMETIC_ASPECT_PATTERN.test(value);
    if (isCosmetic && !declared.has(value)) continue;
    if (!cleaned.includes(value)) cleaned.push(value);
  }
  return cleaned;
}

const EMPTY_HELD_ITEMS = new Set(['minecraft:air', 'air', 'none', 'cobblemon:none']);

/** heldItem da fonte é uma lista de alternativas (o RCT sorteia/escolhe uma): vira lista de ids, nunca um item escolhido. */
function heldItemAlternatives(heldItem) {
  const list = (Array.isArray(heldItem) ? heldItem : [heldItem])
    .filter((entry) => typeof entry === 'string' && entry.trim().length > 0 && !EMPTY_HELD_ITEMS.has(entry.trim().toLowerCase()))
    .map((entry) => withNamespace(entry.trim()));
  return list.length > 0 ? list : null;
}

function trainerFormatOf(json) {
  if (json.battleFormat !== undefined) return FORMATS[json.battleFormat] ?? 'unknown';
  if (json.battleType !== undefined) return BATTLE_TYPES[String(json.battleType).toLowerCase()] ?? 'unknown';
  return 'singles'; // TrainerTeam.battleFormat inicia em GEN_9_SINGLES
}

export function deriveTrainer(json, {id, jar, sha256, file, mob, species = null}) {
  if (!Array.isArray(json.team) || json.team.length === 0) throw new Error(`treinador sem time: ${file}`);
  const name =
    (typeof json.name === 'string' && json.name.trim()) ||
    (typeof json.displayName === 'string' && json.displayName.trim()) ||
    (typeof json.identity === 'string' && json.identity.trim()) ||
    prettifyId(id);
  return {
    id,
    name,
    format: trainerFormatOf(json),
    ai: json.ai ?? null,
    battleRules: {maxItemUses: json.battleRules?.maxItemUses ?? null},
    bag: (json.bag ?? []).map((entry) => ({item: withNamespace(entry.item), quantity: entry.quantity ?? 1})),
    mob: mob
      ? {
          type: mob.type ?? null,
          signatureItem: mob.signatureItem ? withNamespace(mob.signatureItem) : null,
          optional: mob.optional === true,
          biomes: Array.isArray(mob.biomeTagWhitelist) ? [...mob.biomeTagWhitelist] : [],
          excludedBiomes: Array.isArray(mob.biomeTagBlacklist) ? [...mob.biomeTagBlacklist] : [],
        }
      : null,
    team: json.team.map((pokemon) => {
      const speciesId = withNamespace(pokemon.species);
      const slug = speciesId.replace(/^[^:]+:/, '');
      return {
        speciesId,
        level: pokemon.level,
        moves: (pokemon.moveset ?? []).map(withNamespace),
        ability: pokemon.ability ?? null,
        nature: pokemon.nature ?? null,
        heldItem: heldItemAlternatives(pokemon.heldItem),
        ivs: normalizeTrainerStats(pokemon.ivs),
        evs: normalizeTrainerStats(pokemon.evs),
        aspects: normalizeTrainerAspects(pokemon.aspects, species?.[slug] ?? null, species !== null),
      };
    }),
    source: {jar, sha256, file},
  };
}

/**
 * Séries do RCT. Cada série tem metadados (data/<ns>/series/<id>.json) e membros: treinadores com arquivo em
 * mobs/trainers/<dir>/<id>.json cujo `series` a lista, mais (inferido) treinadores sem arquivo próprio cujo id começa com
 * `<grupo>_` de um mobs/trainers/groups/<grupo>.json que a lista (vence o prefixo mais longo).
 * `requires` é uma lista de grupos "qualquer um de" (requiredDefeats): o treinador libera quando todos os grupos têm uma vitória.
 */
export function deriveSeries({namespace, seriesMeta, mobs, groups, trainerIds}) {
  const own = new Set(Object.keys(mobs));
  const groupNames = Object.keys(groups).sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  const nodeFor = (json, via) => ({
    type: json.type ?? null,
    optional: json.optional === true,
    requires: (json.requiredDefeats ?? [])
      .filter((group) => group.length > 0)
      .map(
        // grupo vazio (`[[]]` nas séries do KubeJS) não exige nada
        (group) => group.map((id) => `${namespace}:${id}`),
      ),
    via,
  });
  const result = {};
  for (const seriesId of Object.keys(seriesMeta).sort()) {
    const meta = seriesMeta[seriesId];
    const graph = {};
    for (const [id, json] of Object.entries(mobs)) if (json.series?.includes(seriesId)) graph[`${namespace}:${id}`] = nodeFor(json, 'mob');
    for (const id of trainerIds) {
      if (own.has(id)) continue;
      const group = groupNames.find((name) => id.startsWith(`${name}_`));
      if (group && groups[group].series?.includes(seriesId)) graph[`${namespace}:${id}`] = nodeFor(groups[group], `group:${group}`);
    }
    result[seriesId] = {
      difficulty: meta.difficulty ?? null,
      requiredSeries: meta.requiredSeries ?? [],
      initialLevelCap: meta.initialLevelCap ?? null,
      relativeLevelCap: meta.relativeLevelCap ?? null,
      trainerIds: Object.keys(graph).sort(),
      order: topologicalOrder(graph, seriesId),
      graph: Object.fromEntries(Object.entries(graph).sort(([a], [b]) => (a < b ? -1 : 1))),
    };
  }
  return result;
}

function topologicalOrder(graph, seriesId) {
  const placed = new Set();
  const order = [];
  const pending = new Set(Object.keys(graph));
  while (pending.size > 0) {
    const ready = [...pending]
      .filter((id) =>
        graph[id].requires.every((group) =>
          group.some((dependency) => placed.has(dependency) || (!pending.has(dependency) && !(dependency in graph))),
        ),
      )
      .sort();
    if (ready.length === 0) throw new Error(`dependência cíclica na série ${seriesId}`);
    for (const id of ready) {
      placed.add(id);
      pending.delete(id);
      order.push(id);
    }
  }
  return order;
}

/**
 * Campanha por série: uma etapa por treinador "lógico". Os membros de um mesmo grupo de `requiredDefeats` são irmãos no RCT
 * (vencer um conta como vencer todos), então formam uma única etapa com várias variantes. Qual variante aparece é um sorteio
 * ponderado no spawn (TrainerSpawner.computeWeight), sem regra por escolha inicial/dificuldade: variantes ficam `ambiguous`.
 * Etapas só opcionais saem de `stages` e ficam em `optionalTrainerIds`.
 */
export function deriveCampaign({series, trainers, levelCapConfig}) {
  const byId = new Map(trainers.map((trainer) => [trainer.id, trainer]));
  const result = {};
  for (const [seriesId, entry] of Object.entries(series)) {
    const position = new Map(entry.order.map((id, index) => [id, index]));
    const parent = new Map(entry.trainerIds.map((id) => [id, id]));
    const find = (id) => {
      let root = id;
      while (parent.get(root) !== root) root = parent.get(root);
      parent.set(id, root);
      return root;
    };
    for (const id of entry.trainerIds) {
      for (const group of entry.graph[id].requires) {
        const members = group.filter((member) => parent.has(member));
        for (const member of members.slice(1)) parent.set(find(member), find(members[0]));
      }
    }
    const classes = new Map();
    for (const id of [...entry.trainerIds].sort((a, b) => position.get(a) - position.get(b))) {
      const root = find(id);
      if (!classes.has(root)) classes.set(root, []);
      classes.get(root).push(id);
    }
    const stageOf = new Map();
    const draft = [];
    for (const members of classes.values()) {
      const stageId = `${seriesId}:${members[0].split(':')[1]}`;
      for (const member of members) stageOf.set(member, stageId);
      draft.push({stageId, members});
    }
    const optionalTrainerIds = [];
    const main = [];
    for (const stage of draft) {
      const nodes = stage.members.map((id) => entry.graph[id]);
      if (nodes.every((node) => node.optional)) optionalTrainerIds.push(...stage.members);
      else main.push(stage);
    }
    const mainIds = new Set(main.map((stage) => stage.stageId));
    const requiresOf = (stage) =>
      [
        ...new Set(
          stage.members.flatMap((id) => entry.graph[id].requires.map((group) => stageOf.get(group.find((member) => stageOf.has(member))))),
        ),
      ].filter((stageId) => stageId && stageId !== stage.stageId && mainIds.has(stageId));
    const stages = main.map((stage) => ({stage, requires: requiresOf(stage).sort()}));
    const placed = new Set();
    const ordered = [];
    while (ordered.length < stages.length) {
      const next = stages.find((item) => !placed.has(item.stage.stageId) && item.requires.every((required) => placed.has(required)));
      if (!next) throw new Error(`dependência cíclica entre etapas da série ${seriesId}`);
      placed.add(next.stage.stageId);
      ordered.push(next);
    }
    const seen = new Map();
    const totals = new Map();
    for (const {stage} of ordered) {
      const name = byId.get(stage.members[0])?.name ?? stage.members[0];
      totals.set(name, (totals.get(name) ?? 0) + 1);
    }
    const caps = computeStageCaps({entry, ordered, byId, config: levelCapConfig});
    result[seriesId] = {
      levelCapRule: caps.rule,
      stages: ordered.map(({stage, requires}, index) => {
        const first = byId.get(stage.members[0]);
        const baseName = first?.name ?? stage.members[0];
        const n = (seen.get(baseName) ?? 0) + 1;
        seen.set(baseName, n);
        const variants = stage.members.map((id) => {
          const trainer = byId.get(id);
          return {
            id,
            format: trainer?.format ?? 'unknown',
            maxLevel: Math.max(...(trainer?.team ?? []).map((pokemon) => pokemon.level)),
            teamSize: trainer?.team.length ?? 0,
            optional: entry.graph[id].optional,
          };
        });
        const ambiguous = variants.length > 1;
        return {
          stageId: stage.stageId,
          name: totals.get(baseName) > 1 ? `${baseName} · ${n}º encontro` : baseName,
          type: entry.graph[stage.members[0]].type,
          order: index,
          requires,
          capBefore: caps.byStage.get(stage.stageId).capBefore,
          capAfter: caps.byStage.get(stage.stageId).capAfter,
          capUnknownReason: caps.byStage.get(stage.stageId).unknownReason,
          ambiguous,
          ambiguousReason: ambiguous
            ? 'O RCT sorteia uma destas equipes quando o treinador aparece; vencer qualquer uma conta para a etapa.'
            : null,
          variants,
        };
      }),
      optionalTrainerIds: optionalTrainerIds.sort(),
    };
  }
  return result;
}

/**
 * Mapeamento espécie -> fonte de arte. O app só consegue arte 2D do PokeAPI/HOME por número da dex nacional: os JARs do
 * modpack trazem apenas texturas de modelo 3D (atlas UV em assets/cobblemon/textures/pokemon/<dex>_<slug>/), que não servem como retrato.
 * A chave é o slug do Cobblemon (nome-independente); `forms` lista as formas declaradas pela espécie e as observadas nos times dos adversários (`declared: false`), por conjunto de aspectos.
 */
export function deriveArtworkSources(species, slugs, trainers = []) {
  const key = (aspects) => [...aspects].sort().join('+');
  const observed = new Map();
  for (const trainer of trainers) {
    for (const pokemon of trainer.team) {
      if (pokemon.aspects.length === 0) continue;
      const slug = pokemon.speciesId.split(':').pop();
      if (!observed.has(slug)) observed.set(slug, new Map());
      observed.get(slug).set(key(pokemon.aspects), [...pokemon.aspects].sort());
    }
  }
  const result = {};
  for (const slug of slugs) {
    const json = species[slug];
    const forms = new Map();
    for (const form of json.forms ?? []) {
      if ((form.aspects ?? []).length > 0)
        forms.set(key(form.aspects), {name: form.name, aspects: [...form.aspects].sort(), declared: true});
    }
    for (const [formKey, aspects] of observed.get(slug) ?? [])
      if (!forms.has(formKey)) forms.set(formKey, {name: null, aspects, declared: false});
    result[slug] = {
      nationalDex: Number.isInteger(json.nationalPokedexNumber) ? json.nationalPokedexNumber : null,
      source: 'pokeapi-home-dex',
      forms: [...forms.values()].sort((x, y) => (key(x.aspects) < key(y.aspects) ? -1 : 1)),
    };
  }
  return result;
}

const MAX_LEVEL = 100;

/**
 * Level cap por etapa pela regra do mod (LevelUtils.levelCap / trainerLevel, bytecode do rctmod 0.18.1-beta):
 *   trainerLevel(T) = max( min(100, max(0, nívelMáximoDoTime(T) + relativeLevelCap)), max_{R em requiredDefeats(T)} trainerLevel(R) )
 *   levelCap(vencidos) = max( initialLevelCap, min_{N em próximos(vencidos)} trainerLevel(N) ), 100 se não há próximo.
 * "Próximo" = nó não opcional, não vencido, com cada grupo de requiredDefeats satisfeito por algum membro vencido.
 * Opcional = opcional, ou com irmão/pré-requisito opcional (TrainerNode.isOptional). capBefore: só os pré-requisitos
 * transitivos da etapa vencidos; capAfter: esses mais a própria etapa (vencida em qualquer variante). Etapas paralelas
 * não vencidas entram na fronteira, então o cap é o da menor entre elas.
 */
function computeStageCaps({entry, ordered, byId, config}) {
  const graph = entry.graph;
  const initial = entry.initialLevelCap ?? config.initialLevelCap;
  const relative = entry.relativeLevelCap ?? config.relativeLevelCap;
  const rule = {
    initialLevelCap: initial,
    initialLevelCapSource: entry.initialLevelCap === null ? 'config/rctmod-server.toml' : 'série',
    relativeLevelCap: relative,
    relativeLevelCapSource: entry.relativeLevelCap === null ? 'config/rctmod-server.toml' : 'série',
  };
  const siblingsOf = new Map();
  for (const node of Object.values(graph)) {
    for (const group of node.requires) {
      for (const member of group) siblingsOf.set(member, [...(siblingsOf.get(member) ?? []), ...group]);
    }
  }
  const lacking = new Set(Object.keys(graph).filter((id) => (byId.get(id)?.team ?? []).length === 0));
  const memo = new Map();
  const trainerLevel = (id, trail = new Set()) => {
    if (memo.has(id)) return memo.get(id);
    if (trail.has(id)) return 0;
    trail.add(id);
    const team = byId.get(id)?.team ?? [];
    const own = Math.min(MAX_LEVEL, Math.max(0, Math.max(0, ...team.map((pokemon) => pokemon.level)) + relative));
    const required = (graph[id]?.requires ?? []).flat().filter((requiredId) => requiredId in graph);
    const level = Math.max(own, ...required.map((requiredId) => trainerLevel(requiredId, trail)));
    trail.delete(id);
    memo.set(id, level);
    return level;
  };
  const optionalMemo = new Map();
  const isOptional = (id, trail = new Set()) => {
    if (optionalMemo.has(id)) return optionalMemo.get(id);
    if (trail.has(id)) return false;
    trail.add(id);
    const node = graph[id];
    const siblings = (siblingsOf.get(id) ?? []).filter((sibling) => sibling !== id);
    const value =
      node.optional ||
      siblings.some((sibling) => isOptional(sibling, trail)) ||
      node.requires.flat().some((requiredId) => requiredId in graph && isOptional(requiredId, trail));
    trail.delete(id);
    optionalMemo.set(id, value);
    return value;
  };
  const lackingMemo = new Map();
  const dependsOnLacking = (id, trail = new Set()) => {
    if (lackingMemo.has(id)) return lackingMemo.get(id);
    if (trail.has(id)) return false;
    trail.add(id);
    const value =
      lacking.has(id) ||
      (graph[id]?.requires ?? []).flat().some((requiredId) => requiredId in graph && dependsOnLacking(requiredId, trail));
    trail.delete(id);
    lackingMemo.set(id, value);
    return value;
  };
  const stageMembers = new Map(ordered.map(({stage}) => [stage.stageId, stage.members]));
  const cap = (defeatedStages) => {
    const defeated = new Set(defeatedStages.flatMap((stageId) => stageMembers.get(stageId)));
    const frontier = Object.keys(graph).filter(
      (id) => !defeated.has(id) && !isOptional(id) && graph[id].requires.every((group) => group.some((member) => defeated.has(member))),
    );
    const levels = frontier.map((id) => trainerLevel(id));
    const value = frontier.length === 0 ? MAX_LEVEL : Math.max(initial, Math.min(...levels));
    const unknown = frontier.some((id) => dependsOnLacking(id));
    return {value, missing: unknown};
  };
  const stageIds = ordered.map(({stage}) => stage.stageId);
  const requiresOf = new Map(ordered.map(({stage, requires}) => [stage.stageId, requires]));
  const ancestors = (stageId, seen = new Set()) => {
    for (const required of requiresOf.get(stageId) ?? []) {
      if (!seen.has(required)) {
        seen.add(required);
        ancestors(required, seen);
      }
    }
    return seen;
  };
  const byStage = new Map();
  for (const stageId of stageIds) {
    const before = [...ancestors(stageId)];
    const capBefore = cap(before);
    const capAfter = cap([...before, stageId]);
    const unknown = capBefore.missing || capAfter.missing;
    byStage.set(stageId, {
      capBefore: unknown ? null : capBefore.value,
      capAfter: unknown ? null : capAfter.value,
      unknownReason: unknown ? 'time de algum treinador da fronteira ou de seus pré-requisitos ausente em trainers.json' : null,
    });
  }
  return {rule, byStage};
}

/**
 * Conquistas de derrota de treinador (`<ns>:trainers/<nome>`) do RCT: cada uma vale por derrotar qualquer um dos treinadores
 * listados, uma vez. O save do jogador marca `done` nelas mesmo quando o contador de progresso (`progressDefeats`) está zerado.
 * Só entram as de gatilho `rctmod:defeat_count` com ids de treinador e `count` 1. `files`: `[{namespace, name, json}]`.
 */
export function deriveAdvancements(files) {
  const output = {};
  for (const {namespace, name, json} of [...files].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const criteria = Object.values(json.criteria ?? {});
    if (criteria.length !== 1) continue;
    const [{trigger, conditions}] = criteria;
    const ids = Array.isArray(conditions?.trainer_ids)
      ? conditions.trainer_ids
      : typeof conditions?.trainer_id === 'string' && conditions.trainer_id.length > 0
        ? [conditions.trainer_id]
        : null;
    if (trigger !== 'rctmod:defeat_count' || conditions?.count !== 1 || !ids || ids.length === 0) continue;
    output[`${namespace}:trainers/${name}`] = ids.map((id) => (String(id).includes(':') ? String(id) : `${namespace}:${id}`)).sort();
  }
  return output;
}

const ABILITY_DESCRIPTION_KEY = /^cobblemon\.ability\.([a-z0-9]+)\.desc$/;

/** Efeito limpo: só os campos presentes, para o arquivo não crescer com `undefined`. */
function cleanEffect(effect) {
  const output = {};
  if (typeof effect.chance === 'number' || effect.chance === null) output.chance = effect.chance;
  if (typeof effect.status === 'string' && effect.status.length > 0) output.status = effect.status;
  if (effect.boosts && Object.keys(effect.boosts).length > 0) output.boosts = effect.boosts;
  if (effect.selfBoosts && Object.keys(effect.selfBoosts).length > 0) output.selfBoosts = effect.selfBoosts;
  // Só a chance, sem dizer do quê, não é um efeito.
  return output.status || output.boosts || output.selfBoosts ? output : null;
}

/**
 * Efeitos secundários e próprios de um golpe a partir dos fatos literais do Showdown: `secondary` (ou o primeiro
 * de `secondaries`), status/volatileStatus, boosts, self.boosts, dreno, crítico elevado e prioridade. Callback ou
 * expressão que não seja literal é ignorado: melhor sem efeito do que com efeito inventado.
 */
export function deriveMoveEffects(facts) {
  if (!facts || typeof facts !== 'object') return [];
  const effects = [];
  const secondary =
    facts.secondary && typeof facts.secondary === 'object'
      ? facts.secondary
      : Array.isArray(facts.secondaries)
        ? facts.secondaries[0]
        : null;
  if (secondary && typeof secondary === 'object') {
    const boosts = secondary.boosts && typeof secondary.boosts === 'object' ? secondary.boosts : undefined;
    const selfBoosts = secondary.self?.boosts && typeof secondary.self.boosts === 'object' ? secondary.self.boosts : undefined;
    const status =
      typeof secondary.status === 'string'
        ? secondary.status
        : typeof secondary.volatileStatus === 'string'
          ? secondary.volatileStatus
          : undefined;
    const cleaned = cleanEffect({chance: typeof secondary.chance === 'number' ? secondary.chance : null, status, boosts, selfBoosts});
    if (cleaned) effects.push(cleaned);
  }
  if (typeof facts.status === 'string') {
    const cleaned = cleanEffect({chance: 100, status: facts.status});
    if (cleaned) effects.push(cleaned);
  }
  if (typeof facts.volatileStatus === 'string') {
    const cleaned = cleanEffect({chance: 100, status: facts.volatileStatus});
    if (cleaned) effects.push(cleaned);
  }
  if (facts.boosts && typeof facts.boosts === 'object') {
    const cleaned = cleanEffect(facts.target === 'self' ? {chance: 100, selfBoosts: facts.boosts} : {chance: 100, boosts: facts.boosts});
    if (cleaned) effects.push(cleaned);
  }
  if (facts.self?.boosts && typeof facts.self.boosts === 'object') {
    const cleaned = cleanEffect({chance: 100, selfBoosts: facts.self.boosts});
    if (cleaned) effects.push(cleaned);
  }
  if (Array.isArray(facts.drain) && facts.drain.length === 2 && facts.drain[1] !== 0) {
    effects.push({chance: 100, status: 'drain'});
  }
  if (typeof facts.critRatio === 'number' && facts.critRatio >= 2) effects.push({chance: null, status: 'crit'});
  if (typeof facts.priority === 'number' && facts.priority > 0) effects.push({chance: null, status: 'prio'});
  return effects;
}

/**
 * PP base, precisão e descrição em português dos golpes, e descrição em português das habilidades.
 * `lang`: pt_br.json do Cobblemon; `movePp`: PP base por id de golpe (null quando o Showdown não traz).
 * `moveAccuracy`: precisão por id; null quando o Showdown não traz número (`accuracy: true`, golpe que nunca erra, ou dado ausente).
 * `moveEffects`: efeitos por id; golpe sem efeito não ganha o campo.
 */
export function deriveTexts({lang, movePp, moveAccuracy, moveEffects = {}}) {
  const moves = {};
  for (const id of Object.keys(movePp).sort()) {
    const entry = {pp: movePp[id] ?? null, accuracy: moveAccuracy[id] ?? null, description: lang[`cobblemon.move.${id}.desc`] ?? null};
    if (Array.isArray(moveEffects[id]) && moveEffects[id].length > 0) entry.effects = moveEffects[id];
    moves[id] = entry;
  }
  const abilities = {};
  for (const key of Object.keys(lang).sort()) {
    const match = ABILITY_DESCRIPTION_KEY.exec(key);
    if (match) abilities[match[1]] = lang[key];
  }
  return {moves, abilities};
}
