'use strict';

const calc = require('@smogon/calc');
const {COMPATIBILITY} = require('../real-damage.cjs');
const {assessEligibility} = require('./eligibility.cjs');
const {prepareOpponents, referenceLevelOf} = require('./engine.cjs');
const {lookup, pveOpponents, trainerOpponents} = require('./opponents.cjs');
const {coverage, evaluateAt, evolutionChain, levelChain, newCache, teamValue} = require('./outlook.cjs');

const generation = calc.Generations.get(9);
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const WILD_IVS = 15;
const MAX_GROWING = 4;
const MAX_READY = 4;
const FUTURE_PASS = 80;
const NEVER_RECOMMENDED_LABELS = new Set(['legendary', 'mythical', 'paradox', 'ultra_beast']);
const REGIONAL_FEATURE = /^(alolan|galarian|hisuian|paldean)/;
const BUCKET_ORDER = ['common', 'uncommon', 'rare', 'ultra-rare'];
const CATCH_ORDER = ['liberada', 'depende-do-nível', 'bloqueada'];
const RARITY_SCORE = {common: 3, uncommon: 1, rare: -4, 'ultra-rare': -12};
const RARITY_LABEL = {common: 'Comum', uncommon: 'Incomum', rare: 'Raro', 'ultra-rare': 'Muito raro'};
const TIME_LABELS = {
  day: 'dia',
  night: 'noite',
  dusk: 'entardecer',
  morning: 'manhã',
  '5000-10999': 'meio-dia (ticks 5000-10999)',
  '11000-16999': 'fim de tarde (ticks 11000-16999)',
  '17000-22999': 'madrugada (ticks 17000-22999)',
};
const LIMITS = Object.freeze([
  'Só spawns naturais conhecidos dos arquivos do jogo; antecondições, peso exato e eventos especiais não são avaliados.',
  'Lendários, míticos, paradoxos e ultra beasts não são recomendados; shiny não é considerado.',
  'O app não lê inventário (Poké Balls); esse requisito fica como não verificado.',
]);

const titleCase = (value) =>
  value
    .replace(/^[^:]+:/, '')
    .replace(/[_/-]+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

// --- Spawns legíveis ---------------------------------------------------------------------------------------------

function biomeText(entry, biomes) {
  if (!entry.startsWith('#')) return lookup(biomes.names, entry) ?? titleCase(entry);
  const tag = entry.slice(1);
  const label = titleCase(tag.split('/').at(-1)).replace(/^Is /, '');
  if (lookup(biomes.incompleteTags, tag)) return `${label} (lista de biomas incompleta)`;
  const list = lookup(biomes.tags, tag);
  if (!list) return label;
  if (list.length <= 6) return list.map((id) => lookup(biomes.names, id) ?? titleCase(id)).join(', ');
  return `${label} (${list.length} biomas)`;
}

function conditionTexts(condition) {
  const texts = [];
  if (condition.timeRange !== undefined) texts.push(`horário: ${lookup(TIME_LABELS, condition.timeRange) ?? condition.timeRange}`);
  if (condition.minSkyLight !== undefined || condition.maxSkyLight !== undefined) {
    texts.push(`luz do céu ${condition.minSkyLight ?? 0} a ${condition.maxSkyLight ?? 15}`);
  }
  if (condition.minLight !== undefined || condition.maxLight !== undefined) {
    texts.push(`luz do bloco ${condition.minLight ?? 0} a ${condition.maxLight ?? 15}`);
  }
  if (condition.canSeeSky !== undefined) texts.push(condition.canSeeSky ? 'a céu aberto' : 'sob teto');
  if (condition.isRaining !== undefined) texts.push(condition.isRaining ? 'com chuva' : 'sem chuva');
  if (condition.isThundering) texts.push('com tempestade');
  if (condition.structures?.length) texts.push(`estrutura: ${condition.structures.map(titleCase).join(' ou ')}`);
  if (condition.minY !== undefined || condition.maxY !== undefined) {
    texts.push(`altura Y ${condition.minY ?? 'mín.'} a ${condition.maxY ?? 'máx.'}`);
  }
  if (condition.fluid) texts.push(`em ${titleCase(condition.fluid.replace(/^#/, ''))}`);
  if (condition.neededNearbyBlocks?.length) texts.push(`perto de ${condition.neededNearbyBlocks.map(titleCase).join(', ')}`);
  if (condition.moonPhase !== undefined) texts.push(`fase da lua ${condition.moonPhase}`);
  if (condition.isSlimeChunk) texts.push('em chunk de slime');
  if (condition.rodType) texts.push(`pesca com ${titleCase(condition.rodType)}`);
  if (condition.bait) texts.push(`isca ${titleCase(condition.bait)}`);
  return texts;
}

function spawnOf(entry, biomes) {
  const names = (entry.condition.biomes ?? []).map((biome) => biomeText(biome, biomes));
  return {
    biomes: names.length > 0 ? names : ['qualquer bioma'],
    /** Tags cruas do jogo, para o ícone do bioma. */
    biomeIds: [...(entry.condition.biomes ?? [])],
    /** `timeRange` do spawn, quando o arquivo traz. */
    time: entry.condition.timeRange ?? null,
    conditions: conditionTexts(entry.condition),
    levelMin: entry.level.min,
    levelMax: entry.level.max,
    bucket: entry.bucket,
    position: entry.position,
    weight: entry.weight,
  };
}

const publicSpawn = ({weight: _weight, ...spawn}) => spawn;

/** `accept` filtra a entrada crua antes de virar spawn legível (o treino usa nível, bucket e condições). */
function usableSpawns(entries, biomes, {accept} = {}) {
  return entries
    .filter((entry) => entry.type === 'pokemon' && !(entry.features ?? []).some((feature) => REGIONAL_FEATURE.test(feature)))
    .filter((entry) => entry.level && Number.isSafeInteger(entry.level.min) && Number.isSafeInteger(entry.level.max))
    .filter((entry) => (accept ? accept(entry) : true))
    .map((entry) => spawnOf(entry, biomes))
    .sort(
      (left, right) =>
        BUCKET_ORDER.indexOf(left.bucket) - BUCKET_ORDER.indexOf(right.bucket) ||
        right.weight - left.weight ||
        left.levelMin - right.levelMin,
    );
}

function catchStatus(spawn, limit) {
  if (spawn.levelMax <= limit) return 'liberada';
  if (spawn.levelMin > limit) return 'bloqueada';
  return 'depende-do-nível';
}

// --- Candidatas --------------------------------------------------------------------------------------------------

function candidateSpecies(spawnData, compatibility = COMPATIBILITY) {
  const output = [];
  for (const [slug, entries] of Object.entries(spawnData.pools.species)) {
    const speciesId = `cobblemon:${slug}`;
    const species = lookup(compatibility.species, speciesId);
    const rules = lookup(spawnData.rules.species, slug);
    if (!species || (rules?.labels ?? []).some((label) => NEVER_RECOMMENDED_LABELS.has(label))) continue;
    const spawns = usableSpawns(entries, spawnData.biomes);
    if (spawns.length === 0) continue;
    output.push({speciesId, slug, species, spawns, regions: rules?.pikaStarRegions ?? null});
  }
  return output;
}

function wildSpec(candidate, level, compatibility = COMPATIBILITY) {
  const abilityId = candidate.species.abilities.find((id) => lookup(compatibility.abilities, id));
  return {
    species: candidate.species,
    level,
    nature: compatibility.natures['cobblemon:hardy'],
    ability: lookup(compatibility.abilities, abilityId),
    ivs: Object.fromEntries(STATS.map((stat) => [stat, WILD_IVS])),
    evs: Object.fromEntries(STATS.map((stat) => [stat, 0])),
    item: '',
  };
}

function wildEntry(candidate, level, compatibility = COMPATIBILITY) {
  return {
    individual: {speciesId: candidate.speciesId, formId: 'normal', level},
    profile: wildSpec(candidate, level, compatibility),
    known: {equipped: [], learned: []},
  };
}

function vectorCount(wins) {
  return wins.filter(Boolean).length;
}

function lineRoot(speciesId, parents) {
  let current = speciesId.replace(/^[^:]+:/, '');
  const seen = new Set();
  while (parents.has(current) && !seen.has(current)) {
    seen.add(current);
    current = parents.get(current);
  }
  return current;
}

/** Teto de captura: level cap quando o pack tem regra, senão o nível de referência da party. */
function captureCeiling({hasCatchLevelRule, firstPartyLevel, rules, referenceLevel}) {
  if (!hasCatchLevelRule) return referenceLevel;
  return firstPartyLevel ?? rules.outOfBattle.noLeaderMaxLevel;
}

/**
 * Capturas ao alcance: duas listas (crescendo e prontas), com o nível em que foram avaliadas, a cadeia por nível,
 * quantos adversários vencem hoje e no horizonte e qual membro da party cada uma substitui.
 */
async function buildCapturePlan({snapshot, request, data, checkpoint = async () => {}}) {
  const compatibility = data?.compatibility ?? COMPATIBILITY;
  const hasCatchLevelRule = data?.pack?.capabilities?.catchLevelRule !== false && data.spawns.rules.outOfBattle !== null;
  const hasPikaStar = data?.pack?.capabilities?.pikaStar !== false && data.spawns.rules.pikaStar !== null;
  const primarySeries = data?.pack && Object.hasOwn(data.pack, 'primarySeries') ? data.pack.primarySeries : undefined;
  const individuals = snapshot.individuals;
  const assumptions = [];
  const referenceLevel = referenceLevelOf(individuals, assumptions);
  const horizonLevel = Math.max(referenceLevel, Math.min(100, referenceLevel + 10, request.levelCap ?? 100));
  const opponentsAt = (level) =>
    request.goal.kind === 'trainer'
      ? trainerOpponents(data.trainers, request.goal.trainerId, {compatibility})
      : pveOpponents(data.trainers, data.series, level, {
          compatibility,
          ...(primarySeries !== undefined ? {primarySeries} : {}),
        });
  const now = prepareOpponents(opponentsAt(referenceLevel), assumptions);
  const future = request.goal.kind === 'trainer' ? now : prepareOpponents(opponentsAt(horizonLevel), assumptions);
  if (request.goal.kind === 'trainer') assumptions.push('O mesmo time do treinador é usado hoje e no horizonte.');
  if (horizonLevel <= referenceLevel) assumptions.push('O level cap não permitiu horizonte acima do nível de referência.');

  const party = assessEligibility(individuals, compatibility)
    .eligible.filter((entry) => entry.individual.location.container === 'party')
    .sort((left, right) => left.individual.location.slot - right.individual.location.slot)
    .slice(0, 6);
  // A regra do modpack olha o primeiro da party de verdade, mesmo que ele não entre no cálculo.
  const firstParty = individuals
    .filter((individual) => individual.location.container === 'party')
    .sort((left, right) => left.location.slot - right.location.slot)[0];
  const firstPartyLevel = Number.isSafeInteger(firstParty?.level) ? firstParty.level : null;
  const ceiling = captureCeiling({hasCatchLevelRule, firstPartyLevel, rules: data.spawns.rules, referenceLevel});
  assumptions.push(
    hasCatchLevelRule
      ? `Capturas avaliadas no nível ${ceiling} (limite do primeiro Pokémon da party); o app não vê quem está desmaiado.`
      : `Capturas avaliadas no nível ${ceiling}, o nível de referência da party.`,
  );

  const cache = newCache();
  const partyRows = [];
  for (const entry of party) {
    await checkpoint();
    const today = evaluateAt(entry, entry.individual.speciesId, entry.individual.level, now, data, compatibility, cache);
    const chain = evolutionChain(entry, horizonLevel, future, data, compatibility, cache);
    const final = chain.at(-1) ?? {speciesId: entry.individual.speciesId, formId: entry.individual.formId, level: entry.individual.level};
    const horizon = evaluateAt(entry, final.speciesId, Math.max(horizonLevel, entry.individual.level), future, data, compatibility, cache);
    partyRows.push({
      uuid: entry.individual.uuid,
      speciesId: entry.individual.speciesId,
      today: today ? today.wins : now.map(() => false),
      future: horizon ? horizon.wins : future.map(() => false),
    });
  }
  const hasVacancy = individuals.filter((individual) => individual.location.container === 'party').length < 6;
  const partyToday = partyRows.map((row) => row.today);
  const partyFuture = partyRows.map((row) => row.future);
  const baseValue = teamValue(partyToday) + teamValue(partyFuture);
  const parents = new Map();
  for (const [speciesSlug, evolutions] of Object.entries(data.evolutions ?? {})) {
    for (const evolution of evolutions) {
      if (evolution.toFormId !== 'normal') continue;
      parents.set(evolution.to.replace(/^[^:]+:/, ''), speciesSlug);
    }
  }

  // Quem já tem alguém da linha evolutiva não precisa capturar outro.
  const ownedLines = new Set(individuals.map((individual) => lineRoot(individual.speciesId, parents)));
  const rows = [];
  for (const candidate of candidateSpecies(data.spawns, compatibility)) {
    await checkpoint();
    if (ownedLines.has(lineRoot(candidate.speciesId, parents))) continue;
    const spawns = candidate.spawns
      .filter((spawn) => spawn.levelMin <= ceiling)
      .filter((spawn) => !spawn.conditions.some((condition) => condition.startsWith('estrutura:') || condition.startsWith('perto de')));
    if (spawns.length === 0) continue;
    const main = spawns[0];
    const evaluatedLevel = Math.min(ceiling, main.levelMax);
    const entry = wildEntry(candidate, evaluatedLevel, compatibility);
    const today = evaluateAt(entry, candidate.speciesId, evaluatedLevel, now, data, compatibility, cache);
    if (today === null) continue;
    const stages = levelChain(entry, horizonLevel, data, compatibility);
    const fills = now.filter((_, index) => today.wins[index] && !partyToday.some((wins) => wins[index])).map((opponent) => opponent.id);
    rows.push({
      candidate,
      entry,
      main,
      spawns,
      evaluatedLevel,
      today: today.wins,
      stages,
      fills,
      bucket: main.bucket,
      partial: vectorCount(today.wins) + 3 * fills.length,
    });
  }

  const futureSet = new Set(
    [...rows]
      .sort((left, right) => right.partial - left.partial)
      .slice(0, FUTURE_PASS)
      .concat(rows.filter((row) => row.stages.length > 0 && ['common', 'uncommon'].includes(row.bucket))),
  );

  const suggestions = [];
  for (const row of rows) {
    const {candidate, main, evaluatedLevel, today, stages, fills} = row;
    let winsHorizon = 0;
    let futureWins = null;
    if (futureSet.has(row)) {
      const final = stages.at(-1) ?? {speciesId: candidate.speciesId};
      const horizon = evaluateAt(row.entry, final.speciesId, Math.max(horizonLevel, evaluatedLevel), future, data, compatibility, cache);
      futureWins = horizon ? horizon.wins : future.map(() => false);
      winsHorizon = futureWins ? vectorCount(futureWins) : 0;
    }
    const winsToday = vectorCount(today);
    const score = 0.5 * winsToday + 0.5 * winsHorizon + 3 * fills.length + (RARITY_SCORE[main.bucket] ?? 0);
    if (score <= 0) continue;

    const statuses = row.spawns.map((spawn) => catchStatus(spawn, ceiling));
    const catchable = CATCH_ORDER.find((status) => statuses.includes(status)) ?? 'não verificado';
    if (catchable === 'bloqueada') continue;

    if (futureWins === null) continue;
    let replaces = null;
    let bestValue = baseValue;
    if (hasVacancy) {
      // Com vaga na party ninguém precisa sair: basta a captura melhorar a equipe.
      if (teamValue([...partyToday, today]) + teamValue([...partyFuture, futureWins]) <= baseValue) continue;
    } else {
      for (const [index, member] of partyRows.entries()) {
        const nextFuture = partyFuture.with(index, futureWins);
        // Tapar um buraco de hoje vale, desde que a equipe não fique pior depois.
        if (coverage(nextFuture) < coverage(partyFuture)) continue;
        const value = teamValue(partyToday.with(index, today)) + teamValue(nextFuture);
        if (value > bestValue) {
          bestValue = value;
          replaces = member;
        }
      }
    }
    if (replaces === null && !hasVacancy) continue;
    // Troca só entra se o substituto vence mais hoje ou no horizonte; não basta ganhar cobertura.
    if (replaces !== null && winsToday <= vectorCount(replaces.today) && winsHorizon <= vectorCount(replaces.future)) continue;
    const coveredWith = coverage([...partyRows.filter((member) => member !== replaces).map((member) => member.today), today]);
    const requirementRegions = candidate.regions ?? [];
    const requirements = [];
    if (hasCatchLevelRule) {
      const source = firstPartyLevel === null ? 'party vazia: teto sem líder' : 'nível do primeiro Pokémon da party';
      requirements.push({
        kind: 'nível',
        text: `capturar até o nível ${ceiling} (${source})`,
        status: catchable === 'liberada' ? 'cumprido' : 'pendente',
      });
    }
    if (hasPikaStar && requirementRegions.length > 0) {
      const statusesForRegions = requirementRegions.map((region) => request.pikaStar?.[region]);
      const status = statusesForRegions.some((value) => value === true)
        ? 'cumprido'
        : statusesForRegions.every((value) => value === false)
          ? 'pendente'
          : 'não verificado';
      requirements.push({
        kind: 'pika-star',
        text: `Pika Star de ${requirementRegions.map(titleCase).join(' ou ')}`,
        status,
      });
    }
    const types = generation.species.get(calc.toID(candidate.species.name))?.types ?? [];
    suggestions.push({
      speciesId: candidate.speciesId,
      levelMin: main.levelMin,
      levelMax: main.levelMax,
      evaluatedLevel,
      spawns: row.spawns.slice(0, 4).map(publicSpawn),
      stages: stages.map((stage) => ({speciesId: stage.speciesId, formId: stage.formId, level: stage.level})),
      winsToday,
      winsHorizon,
      total: now.length,
      fillsOpponentIds: fills,
      replaces: replaces && {
        uuid: replaces.uuid,
        speciesId: replaces.speciesId,
        winsToday: vectorCount(replaces.today),
        winsHorizon: vectorCount(replaces.future),
      },
      coveredWith,
      catchable,
      catchableReason:
        catchable === 'liberada'
          ? `Spawns de nível ${main.levelMin} a ${main.levelMax}; cabem no limite de captura ${ceiling}.`
          : catchable === 'depende-do-nível'
            ? `Spawns até o nível ${main.levelMax}; o limite de captura é ${ceiling}.`
            : `Spawns acima do limite de captura ${ceiling}.`,
      requirements,
      score,
      primaryType: types[0] ?? null,
      line: lineRoot(candidate.speciesId, parents),
    });
  }

  const chosen = [];
  const groups = {growing: [], ready: []};
  for (const suggestion of suggestions.sort((left, right) => right.score - left.score)) {
    const group = suggestion.stages.length > 0 ? 'growing' : 'ready';
    const limit = group === 'growing' ? MAX_GROWING : MAX_READY;
    if (groups[group].length >= limit) continue;
    if (groups[group].filter((entry) => entry.primaryType === suggestion.primaryType).length >= 2) continue;
    if (groups[group].some((entry) => entry.line === suggestion.line)) continue;
    groups[group].push(suggestion);
    chosen.push(suggestion);
  }

  return {
    referenceLevel,
    horizonLevel,
    opponents: now.map((opponent) => ({id: opponent.id, speciesId: opponent.speciesId, level: opponent.level})),
    covered: coverage(partyToday),
    growing: groups.growing.map(publicSuggestion),
    ready: groups.ready.map(publicSuggestion),
    assumptions: [...new Set(assumptions)],
    limits: [...LIMITS],
  };
}

function publicSuggestion({score: _score, primaryType: _primaryType, line: _line, ...suggestion}) {
  return suggestion;
}

module.exports = {buildCapturePlan, spawnOf, usableSpawns, RARITY_LABEL};
