'use strict';

const calc = require('@smogon/calc');
const {pokemonFromSpec} = require('../calc-profile.cjs');
const {heldItemCatalogName} = require('../item-id.cjs');
const {COMPATIBILITY} = require('../real-damage.cjs');
const {assessEligibility} = require('./eligibility.cjs');
const {averagePercent, effectiveSpeed, matchupOutcome, prepareOpponents, referenceLevelOf} = require('./engine.cjs');
const {lookup, pveOpponents, trainerOpponents} = require('./opponents.cjs');

const generation = calc.Generations.get(9);
const MAX_GAPS = 30;
const MAX_OWNED = 5;
const MAX_CANDIDATES = 5;
const MAX_SPAWNS = 4;
const WILD_IVS = 15;
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const NEVER_RECOMMENDED_LABELS = new Set(['legendary', 'mythical']);
const REGIONAL_FEATURE = /^(alolan|galarian|hisuian|paldean)/;
const BUCKET_ORDER = ['common', 'uncommon', 'rare', 'ultra-rare'];
const CATCH_ORDER = ['liberada', 'depende-do-nível', 'bloqueada'];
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
  'Lendários e míticos não são recomendados; shiny não é considerado.',
  'O app não lê inventário (Poké Balls); esse requisito fica como não verificado.',
]);

const titleCase = (value) =>
  value
    .replace(/^[^:]+:/, '')
    .replace(/[_/-]+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
const speciesName = (speciesId, compatibility = COMPATIBILITY) => lookup(compatibility.species, speciesId)?.name ?? titleCase(speciesId);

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

// --- Candidatos --------------------------------------------------------------------------------------------------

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

/** Nível em que o candidato é avaliado: o maior que a faixa de spawn permite dentro do limite de captura (ou teto de referência). */
function evaluationLevel(spawns, limit) {
  const allowed = spawns.filter((spawn) => spawn.levelMin <= limit);
  if (allowed.length === 0) return Math.min(...spawns.map((spawn) => spawn.levelMin));
  return Math.max(...allowed.map((spawn) => Math.min(spawn.levelMax, limit)));
}

function levelUpMoves(learnsets, slug, level, compatibility = COMPATIBILITY) {
  const ids = new Set();
  for (const move of lookup(learnsets, slug)?.levelUp ?? []) {
    if (move.level <= level && Object.hasOwn(compatibility.moves, move.moveId)) ids.add(move.moveId);
  }
  return [...ids];
}

function bestMove(attacker, defender, moves) {
  let best = null;
  for (const move of moves) {
    const percent = averagePercent(attacker, defender, move.name);
    if (!best || percent > best.percent) best = {...move, percent};
  }
  return best;
}

function duel(pokemon, moves, opponent) {
  const ours = bestMove(pokemon, opponent.pokemon, moves);
  if (!ours) return null;
  const theirs = bestMove(opponent.pokemon, pokemon, opponent.moves);
  const outcome = matchupOutcome(ours.percent, theirs?.percent ?? 0, effectiveSpeed(pokemon), effectiveSpeed(opponent.pokemon));
  return {ours, theirs, outcome, first: effectiveSpeed(pokemon) > effectiveSpeed(opponent.pokemon)};
}

const turns = (value) => (Number.isFinite(value) ? `${value}` : 'nenhum');

function duelText(subject, opponent, result, compatibility = COMPATIBILITY) {
  const order = result.first ? 'age primeiro' : 'age depois';
  return `${subject} derruba ${speciesName(opponent.speciesId, compatibility)} em ${turns(result.outcome.ourTurns)} turno(s) com ${result.ours.name}, contra ${turns(result.outcome.theirTurns)} do adversário; ${order}.`;
}

function compareDuels(left, right) {
  return right.outcome.score - left.outcome.score;
}

function candidateEntry(candidate, opponent, level, limit, firstPartyLevel, learnsets, pikaStar, options = {}) {
  const compatibility = options.compatibility ?? COMPATIBILITY;
  const hasCatchLevelRule = options.hasCatchLevelRule !== false;
  const hasPikaStar = options.hasPikaStar !== false;
  const spec = wildSpec(candidate, level, compatibility);
  if (!spec.ability) return null;
  const moves = levelUpMoves(learnsets, candidate.slug, level, compatibility).map((id) => ({id, name: compatibility.moves[id].name}));
  const pokemon = pokemonFromSpec(spec);
  const result = duel(pokemon, moves, opponent);
  if (!result?.outcome.wins) return null;
  const min = Math.min(...candidate.spawns.map((spawn) => spawn.levelMin));
  const max = Math.max(...candidate.spawns.map((spawn) => spawn.levelMax));
  const types = generation.species.get(calc.toID(candidate.species.name))?.types ?? [];
  const requirements = [];
  let catchable;
  let catchableReason;
  if (hasCatchLevelRule) {
    const statuses = candidate.spawns.map((spawn) => catchStatus(spawn, limit));
    catchable = CATCH_ORDER.find((status) => statuses.includes(status));
    const source =
      firstPartyLevel === null
        ? 'party vazia: teto de captura sem líder'
        : 'nível do primeiro Pokémon da party, supondo que não esteja desmaiado';
    requirements.push({
      kind: 'nível',
      text: `alvo até o nível ${limit} (${source})`,
      status: catchable === 'liberada' ? 'cumprido' : 'pendente',
    });
    catchableReason = `Spawns de nível ${min} a ${max}; limite de captura ${limit} (${source}). Poké Ball de captura garantida ignora o limite.`;
  } else {
    catchable = 'liberada';
    catchableReason = `Spawns de nível ${min} a ${max}; sem restrição de nível de captura neste modpack.`;
  }
  if (hasPikaStar && candidate.regions?.length) {
    const statuses = candidate.regions.map((region) => pikaStar?.[region]);
    const status = statuses.some((regionStatus) => regionStatus === true)
      ? 'cumprido'
      : statuses.every((regionStatus) => regionStatus === false)
        ? 'pendente'
        : 'não verificado';
    requirements.push({
      kind: 'pika-star',
      text: `advancement Pika Star de ${candidate.regions.join(' ou ')} (allthemons:<região>_pika_star)`,
      status,
    });
  }
  return {
    entry: {
      speciesId: candidate.speciesId,
      reason: `${duelText(`${candidate.species.name} (${types.join('/')}) no nível ${level}`, opponent, result, compatibility)}`,
      spawns: candidate.spawns.slice(0, MAX_SPAWNS).map(publicSpawn),
      catchable,
      catchableReason,
      requirements,
    },
    score: result.outcome.score,
  };
}

function ownedEntries(owned, opponent, compatibility = COMPATIBILITY) {
  const found = [];
  for (const member of owned) {
    const result = duel(member.pokemon, member.moves, opponent);
    if (!result?.outcome.wins) continue;
    const {individual} = member;
    const where = individual.location.container === 'party' ? 'party' : 'PC';
    found.push({
      score: result.outcome.score,
      entry: {
        uuid: individual.uuid,
        speciesId: individual.speciesId,
        level: individual.level,
        container: individual.location.container,
        reason: duelText(
          `${speciesName(individual.speciesId, compatibility)} (${where}, nível ${individual.level})`,
          opponent,
          result,
          compatibility,
        ),
      },
    });
  }
  return found
    .sort(compareDuels)
    .slice(0, MAX_OWNED)
    .map(({entry}) => entry);
}

/**
 * Para cada lacuna do time (adversário que nenhum membro vence): primeiro quem o jogador já tem no PC ou na party fora
 * do time, depois espécies com spawn natural conhecido que vencem o adversário, com onde, quando, nível e se a regra
 * de captura do modpack libera pelo nível da party.
 */
async function buildCapturePlan({snapshot, request, data, checkpoint = async () => {}}) {
  const compatibility = data?.compatibility ?? COMPATIBILITY;
  const hasCatchLevelRule = data?.pack?.capabilities?.catchLevelRule !== false && data.spawns.rules.outOfBattle !== null;
  const hasPikaStar = data?.pack?.capabilities?.pikaStar !== false && data.spawns.rules.pikaStar !== null;
  const primarySeries = data?.pack && Object.hasOwn(data.pack, 'primarySeries') ? data.pack.primarySeries : undefined;
  const individuals = snapshot.individuals;
  if (!Array.isArray(request.gapOpponentIds) || request.gapOpponentIds.length > MAX_GAPS) {
    throw new Error(`gapOpponentIds precisa ter até ${MAX_GAPS} adversários`);
  }
  const assumptions = [];
  const referenceLevel = referenceLevelOf(individuals, assumptions);
  const goal = request.goal;
  const plan =
    goal.kind === 'trainer'
      ? trainerOpponents(data.trainers, goal.trainerId, {compatibility})
      : pveOpponents(data.trainers, data.series, referenceLevel, {
          compatibility,
          ...(primarySeries !== undefined ? {primarySeries} : {}),
        });
  const opponents = prepareOpponents(plan, []);
  const unknown = request.gapOpponentIds.filter((id) => !opponents.some((opponent) => opponent.id === id));
  if (unknown.length > 0) assumptions.push(`Adversários que não existem neste objetivo foram ignorados: ${unknown.join(', ')}.`);
  const gapOpponents = opponents.filter((opponent) => request.gapOpponentIds.includes(opponent.id));

  const party = individuals.filter((individual) => individual.location.container === 'party');
  const firstParty = [...party].sort((left, right) => left.location.slot - right.location.slot)[0];
  const firstPartyLevel = Number.isSafeInteger(firstParty?.level) ? firstParty.level : null;
  const limit = hasCatchLevelRule ? (firstPartyLevel ?? data.spawns.rules.outOfBattle.noLeaderMaxLevel) : null;

  const teamUuids = new Set(request.teamUuids);
  const owned = assessEligibility(
    individuals.filter((individual) => !teamUuids.has(individual.uuid)),
    compatibility,
  ).eligible.map(({individual, profile, known}) => {
    const item = heldItemCatalogName(individual.observed.heldItem, compatibility) ?? '';
    const moves = [...known.equipped, ...known.learned]
      .filter((id, index, all) => all.indexOf(id) === index && Object.hasOwn(compatibility.moves, id))
      .map((id) => ({id, name: compatibility.moves[id].name}));
    return {individual, pokemon: pokemonFromSpec({...profile, item}), moves};
  });
  const candidates = candidateSpecies(data.spawns, compatibility);

  const gaps = [];
  for (const opponent of gapOpponents) {
    await checkpoint();
    const found = [];
    for (const candidate of candidates) {
      const evalCeiling = hasCatchLevelRule
        ? limit
        : Math.max(referenceLevel, Math.min(...candidate.spawns.map((spawn) => spawn.levelMin)));
      const level = evaluationLevel(candidate.spawns, evalCeiling);
      const built = candidateEntry(candidate, opponent, level, limit, firstPartyLevel, data.learnsets, request.pikaStar, {
        compatibility,
        hasCatchLevelRule,
        hasPikaStar,
      });
      if (built) found.push(built);
    }
    found.sort(
      (left, right) =>
        CATCH_ORDER.indexOf(left.entry.catchable) - CATCH_ORDER.indexOf(right.entry.catchable) ||
        right.score - left.score ||
        (left.entry.speciesId < right.entry.speciesId ? -1 : 1),
    );
    const ownedHere = ownedEntries(owned, opponent, compatibility);
    const entries = found.slice(0, MAX_CANDIDATES).map(({entry}) => entry);
    gaps.push({
      opponentId: opponent.id,
      speciesId: opponent.speciesId,
      level: opponent.level,
      owned: ownedHere,
      candidates: entries,
      note:
        entries.length > 0
          ? null
          : 'Nenhuma espécie com spawn natural conhecido vence este adversário com os golpes que aprende por nível até o nível de captura.',
    });
  }
  if (hasCatchLevelRule) {
    assumptions.push(
      `Capturas são avaliadas no maior nível de spawn permitido pelo limite, com IVs ${WILD_IVS}, EVs 0, natureza neutra (Hardy), primeira habilidade do catálogo, sem item e só com golpes aprendidos por nível.`,
      'O app não vê quem está desmaiado: o limite usa o nível do primeiro Pokémon da party.',
    );
  } else {
    assumptions.push(
      `Capturas são avaliadas no maior nível de spawn até o nível de referência da party (${referenceLevel}), com IVs ${WILD_IVS}, EVs 0, natureza neutra (Hardy), primeira habilidade do catálogo, sem item e só com golpes aprendidos por nível.`,
    );
  }
  assumptions.push('Quem já está no PC ou na party fora do time aparece antes de qualquer captura.');
  return {firstPartyLevel, gaps, assumptions, limits: [...LIMITS]};
}

module.exports = {buildCapturePlan, spawnOf, usableSpawns};
