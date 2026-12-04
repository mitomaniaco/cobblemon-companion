'use strict';

const calc = require('@smogon/calc');
const {pokemonFromSpec} = require('../calc-profile.cjs');
const {COMPATIBILITY} = require('../real-damage.cjs');
const {assessEligibility} = require('./eligibility.cjs');
const {averagePercent, effectiveSpeed, matchupOutcome, prepareOpponents, referenceLevelOf} = require('./engine.cjs');
const {parsePart, parseVariant} = require('./evolution-plan.cjs');
const {lookup, pveOpponents, trainerOpponents} = require('./opponents.cjs');
const {evolutionsOf, learnsetOf} = require('./forms.cjs');

const generation = calc.Generations.get(9);
const MAX_PC = 60;
// Troca só entra com ganho de valor de pelo menos 3 e sem derrubar a cobertura de hoje em mais de 1 adversário.
const SWAP_MIN_GAIN = 3;
const SWAP_MAX_COVER_DROP = 1;
const MAX_CHAIN = 3;
const MAX_MOVES = 4;
const IDEAL_MIN_GAIN_PER_OPPONENT = 3;
const HORIZON_LEVELS = 10;
const MAX_LEVEL = 100;
/** Golpes que dependem de condição que o cálculo de 1 contra 1 não vê (protótipo `BAD`). */
const CONDITIONAL_MOVES = new Set([
  'Dream Eater',
  'Last Resort',
  'Fling',
  'Beat Up',
  'Retaliate',
  'Belch',
  'Hyper Beam',
  'Giga Impact',
  'Snore',
  'Spit Up',
  'Self-Destruct',
  'Explosion',
  'Synchronoise',
  'Counter',
  'Focus Punch',
  'Future Sight',
  'Solar Beam',
  'Frenzy Plant',
]);
const KIND_ORDER = {evolui: 0, item: 1, condição: 2};

const withNamespace = (id) => (id.includes(':') ? id : `cobblemon:${id}`);
const titleCase = (id) =>
  id
    .replace(/^[^:]+:/, '')
    .replace(/[_#:-]+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
const moveNameOf = (moveId, compatibility) => lookup(compatibility.moves, moveId)?.name ?? titleCase(moveId);
const moveCategoryOf = (moveId, compatibility) => {
  const name = lookup(compatibility.moves, moveId)?.name;
  return name ? (generation.moves.get(calc.toID(name))?.category ?? null) : null;
};
const moveTypeOf = (moveId, compatibility) => {
  const name = lookup(compatibility.moves, moveId)?.name;
  return name ? (generation.moves.get(calc.toID(name))?.type ?? null) : null;
};
const accuracyOf = (name, texts) => {
  const key = calc.toID(name);
  const accuracy = texts?.moves?.[key]?.accuracy;
  return typeof accuracy === 'number' && accuracy > 0 && accuracy <= 100 ? accuracy / 100 : 1;
};

function newCache() {
  return {percents: new Map(), ids: new WeakMap(), nextId: 0};
}

function pokemonId(pokemon, cache) {
  let id = cache.ids.get(pokemon);
  if (id === undefined) {
    cache.nextId += 1;
    id = cache.nextId;
    cache.ids.set(pokemon, id);
  }
  return id;
}

/** Dano médio em % do HP, com o mesmo número reaproveitado entre avaliações; erro de cálculo vira 0, nunca vitória. */
function percentCached(attacker, defender, moveName, cache) {
  if (!moveName) return 0;
  const key = `${pokemonId(attacker, cache)}|${pokemonId(defender, cache)}|${moveName}`;
  if (cache.percents.has(key)) return cache.percents.get(key);
  let value = 0;
  try {
    value = averagePercent(attacker, defender, moveName);
  } catch {
    value = 0;
  }
  if (!Number.isFinite(value) || value < 0) value = 0;
  cache.percents.set(key, value);
  return value;
}

function moveNamesAt(entry, targetSpeciesId, level, data, compatibility) {
  const names = new Map();
  const add = (moveId) => {
    if (!Object.hasOwn(compatibility.moves, moveId)) return;
    const name = moveNameOf(moveId, compatibility);
    if (!names.has(name)) names.set(name, moveId);
  };
  for (const id of [...entry.known.equipped, ...entry.known.learned]) add(id);
  const current = entry.individual.speciesId;
  for (const move of learnsetOf(data, current, entry.individual.formId)?.levelUp ?? []) if (move.level <= level) add(move.moveId);
  if (targetSpeciesId !== current) {
    for (const move of learnsetOf(data, targetSpeciesId, 'normal')?.levelUp ?? []) if (move.level <= level) add(move.moveId);
  }
  return {names: [...names.keys()], ids: [...names.values()]};
}

function pokemonFor(entry, speciesId, level, compatibility) {
  const species = lookup(compatibility.species, speciesId);
  if (!species) return null;
  // Hoje é o indivíduo de verdade: a habilidade é a do save. A primeira compatível só vale para a forma evoluída.
  const individualAbility = speciesId === entry.individual.speciesId ? entry.profile?.ability : null;
  const fallbackId = (species.abilities ?? []).find((id) => Object.hasOwn(compatibility.abilities, id));
  const abilityName = individualAbility || (fallbackId === undefined ? null : compatibility.abilities[fallbackId]);
  if (!abilityName) return null;
  try {
    return pokemonFromSpec({
      ...entry.profile,
      species: {name: species.name},
      level,
      ability: abilityName,
      item: '',
    });
  } catch {
    return null;
  }
}

function evaluate(pokemon, moveNames, opponents, cache) {
  const wins = [];
  for (const opponent of opponents) {
    let ours = 0;
    for (const name of moveNames) ours = Math.max(ours, percentCached(pokemon, opponent.pokemon, name, cache));
    let theirs = 0;
    for (const move of opponent.moves ?? []) theirs = Math.max(theirs, percentCached(opponent.pokemon, pokemon, move.name, cache));
    wins.push(matchupOutcome(ours, theirs, effectiveSpeed(pokemon), effectiveSpeed(opponent.pokemon)).wins);
  }
  return wins;
}

/** Avalia a espécie/forma no nível, com os golpes que ela teria; `null` quando o cálculo não consegue montar o Pokémon. */
function evaluateAt(entry, speciesId, level, opponents, data, compatibility, cache) {
  const pokemon = pokemonFor(entry, speciesId, level, compatibility);
  if (!pokemon) return null;
  const {names} = moveNamesAt(entry, speciesId, level, data, compatibility);
  return {pokemon, names, wins: evaluate(pokemon, names, opponents, cache)};
}

/** Frase curta da condição para o selo e a dica; o id técnico nunca aparece. */
function conditionSentence(requirements) {
  const parts = requirements.map((requirement) => {
    switch (requirement.kind) {
      case 'amizade':
        return 'amizade alta';
      case 'horário':
        return requirement.text.includes('night') ? 'no horário da noite' : 'no horário de dia';
      case 'item':
        return requirement.text.replace(/^segurando /, 'segurando ');
      case 'golpe':
        return requirement.text.replace(/^conhecer /, 'conhecendo ');
      case 'bioma':
        return requirement.text;
      case 'natureza':
        return requirement.text;
      case 'nível':
        return requirement.text;
      case 'troca':
        return 'troca com outro jogador';
      default:
        return 'uma condição especial';
    }
  });
  return parts.length === 0 ? 'Evolui com uma condição especial' : `Evolui com ${parts.join(', ')}`;
}

/**
 * Classifica uma evolução: nível sozinho (`evolui`), item de contexto (`item`) ou o resto (`condição`).
 * Item vence qualquer contexto extra: bioma ou estrutura só separam a forma regional. Condição com natureza
 * incompatível com o indivíduo (`droppable`) não entra.
 */
function classifyEvolution(evolution, {entry, horizon, compatibility}) {
  const parts = String(evolution.requirement ?? '')
    .split('; ')
    .filter(Boolean);
  const parsed = parts.map(parsePart);
  const levelPart = parsed.find((part) => part.name === 'level');
  const minLevel = levelPart && Number.isSafeInteger(Number(levelPart.args.minLevel)) ? Number(levelPart.args.minLevel) : null;
  const itemPart = parsed.find((part) => part.name === 'requiredContext');
  if (parsed.length === 1 && levelPart && minLevel !== null) {
    return minLevel <= horizon ? {kind: 'evolui', minLevel, itemId: null, text: null} : null;
  }
  if (itemPart && (minLevel === null || minLevel <= horizon)) {
    return {kind: 'item', minLevel, itemId: withNamespace(itemPart.args.value), text: null};
  }
  if (minLevel !== null && minLevel > horizon) return null;
  const {level, observed} = entry.individual;
  const variant = parseVariant(evolution, {level, known: [], movesKnown: false, nature: observed?.nature ?? null, compatibility});
  if (variant.droppable) return null;
  return {
    kind: 'condição',
    minLevel,
    itemId: null,
    text: conditionSentence(variant.requirements),
  };
}

/**
 * Cadeia de evolução até o horizonte: no máximo 3 passos, sem formas alternativas e sem destino fora do catálogo.
 * Com mais de uma opção, vence a que tem mais vitórias no horizonte; empate vai para nível, item, condição e id.
 */
function evolutionChain(entry, horizon, opponents, data, compatibility, cache) {
  const steps = [];
  let speciesId = entry.individual.speciesId;
  let formId = entry.individual.formId;
  let previousLevel = entry.individual.level;
  for (let depth = 0; depth < MAX_CHAIN; depth += 1) {
    const options = (evolutionsOf(data, speciesId, formId) ?? [])
      .filter((evolution) => evolution.toFormId === 'normal' && lookup(compatibility.species, evolution.to))
      .map((evolution) => ({evolution, step: classifyEvolution(evolution, {entry, horizon, compatibility})}))
      .filter((option) => option.step);
    const viable = options.filter((option) => pokemonFor(entry, option.evolution.to, horizon, compatibility) !== null);
    if (viable.length === 0) break;
    let chosen = viable[0];
    if (viable.length > 1) {
      const scored = viable.map((option) => {
        const evaluated = evaluateAt(entry, option.evolution.to, horizon, opponents, data, compatibility, cache);
        return {...option, wins: evaluated ? evaluated.wins.filter(Boolean).length : -1};
      });
      scored.sort(
        (left, right) =>
          right.wins - left.wins ||
          KIND_ORDER[left.step.kind] - KIND_ORDER[right.step.kind] ||
          (left.evolution.to < right.evolution.to ? -1 : 1),
      );
      chosen = scored[0];
    }
    // Condição só pode ser o primeiro passo: depois de uma evolução, a cadeia para nela.
    if (chosen.step.kind === 'condição' && steps.length > 0) break;
    const level = Math.max(previousLevel, chosen.step.minLevel ?? previousLevel);
    steps.push({
      kind: chosen.step.kind,
      speciesId: chosen.evolution.to,
      formId: 'normal',
      level,
      itemId: chosen.step.itemId,
      text: chosen.step.text,
    });
    previousLevel = level;
    speciesId = chosen.evolution.to;
    formId = 'normal';
    if (chosen.step.kind === 'condição') break;
  }
  return steps;
}

const countWins = (wins) => wins.filter(Boolean).length;

function settleAt(speciesId, formId, level) {
  return {speciesId, formId, level};
}

function coverage(vectors) {
  if (vectors.length === 0) return 0;
  return vectors[0].filter((_, index) => vectors.some((wins) => wins[index])).length;
}

function depthOf(vectors) {
  if (vectors.length === 0) return 0;
  return vectors[0].filter((_, index) => vectors.filter((wins) => wins[index]).length >= 2).length;
}

const teamValue = (vectors) => 3 * coverage(vectors) + depthOf(vectors);

/** Uma troca só entra se o ganho no horizonte chega ao mínimo e a cobertura de hoje não cai além do limite. */
function swapAccepted(gain, coverDrop) {
  return gain >= SWAP_MIN_GAIN && coverDrop <= SWAP_MAX_COVER_DROP;
}

/** Golpes candidatos do membro na forma final, com a primeira origem que aparece: equipado, sabe, nível, evolução. */
function idealCandidates(entry, finalSpeciesId, finalLevel, riseLevel, data, compatibility) {
  const candidates = new Map();
  const put = (moveId, source, level = null) => {
    if (!Object.hasOwn(compatibility.moves, moveId)) return;
    const name = moveNameOf(moveId, compatibility);
    if (!candidates.has(name)) candidates.set(name, {moveId, source, level});
  };
  for (const moveId of entry.known.equipped) put(moveId, 'sabe');
  for (const moveId of entry.known.learned) put(moveId, 'sabe');
  for (const move of learnsetOf(data, entry.individual.speciesId, entry.individual.formId)?.levelUp ?? []) {
    if (move.level <= entry.individual.level) put(move.moveId, 'sabe');
    else if (move.level <= Math.min(finalLevel, riseLevel)) put(move.moveId, 'nível', move.level);
  }
  if (finalSpeciesId !== entry.individual.speciesId) {
    for (const move of learnsetOf(data, finalSpeciesId, 'normal')?.levelUp ?? []) {
      if (move.level > finalLevel) continue;
      if (move.level <= riseLevel) put(move.moveId, 'evolução', riseLevel);
      else put(move.moveId, 'nível', move.level);
    }
  }
  return candidates;
}

/**
 * Escolha gulosa de até 4 golpes: entra o que mais aumenta a soma do melhor dano por adversário; para quando o
 * ganho fica abaixo de 3 pontos por adversário. A precisão do texto entra no valor.
 */
function greedyMoves(candidates, pokemon, opponents, texts, cache) {
  const usable = [...candidates.entries()]
    .filter(([name]) => !CONDITIONAL_MOVES.has(name))
    .map(([name, entry]) => ({
      ...entry,
      name,
      values: opponents.map((opponent) => Math.min(100, percentCached(pokemon, opponent.pokemon, name, cache)) * accuracyOf(name, texts)),
    }));
  const chosen = [];
  let best = opponents.map(() => 0);
  while (chosen.length < MAX_MOVES) {
    let pick = null;
    for (const candidate of usable) {
      if (chosen.includes(candidate)) continue;
      const gain = candidate.values.reduce((sum, value, index) => sum + Math.max(best[index], value) - best[index], 0);
      if (!pick || gain > pick.gain) pick = {candidate, gain};
    }
    if (!pick || pick.gain < IDEAL_MIN_GAIN_PER_OPPONENT * opponents.length) break;
    chosen.push(pick.candidate);
    best = best.map((value, index) => Math.max(value, pick.candidate.values[index]));
  }
  return chosen;
}

function averageOf(values) {
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function moveSlots(entry, finalSpeciesId, finalLevel, riseLevel, pokemon, opponents, texts, data, compatibility, cache) {
  const equipped = entry.known.equipped.slice(0, MAX_MOVES);
  const candidates = idealCandidates(entry, finalSpeciesId, finalLevel, riseLevel, data, compatibility);
  const chosen = greedyMoves(candidates, pokemon, opponents, texts, cache);
  const chosenNames = new Set(chosen.map((move) => move.name));
  const currentAverage = (moveId) => {
    if (!Object.hasOwn(compatibility.moves, moveId)) return null;
    const name = moveNameOf(moveId, compatibility);
    // Mesma conta do golpe ideal (com precisão), senão o ganho compararia números diferentes.
    return averageOf(
      opponents.map((opponent) => Math.min(100, percentCached(pokemon, opponent.pokemon, name, cache)) * accuracyOf(name, texts)),
    );
  };
  const slots = Array.from({length: MAX_MOVES}, (_, index) => {
    const moveId = equipped[index] ?? null;
    return {moveId, averagePercent: moveId === null ? null : currentAverage(moveId), ideal: null};
  });
  for (const move of chosen) {
    if (equipped.some((moveId) => moveNameOf(moveId, compatibility) === move.name)) continue;
    const idealAverage = averageOf(move.values);
    const ideal = {
      moveId: move.moveId,
      averagePercent: idealAverage ?? 0,
      gainPercent: null,
      source: move.source,
      level: move.level,
    };
    const empty = slots.find((slot) => slot.moveId === null && slot.ideal === null);
    if (empty) {
      empty.ideal = ideal;
      continue;
    }
    const sameType = moveTypeOf(move.moveId, compatibility);
    const replaceable = slots
      .filter(
        (slot) =>
          slot.moveId !== null &&
          slot.ideal === null &&
          Object.hasOwn(compatibility.moves, slot.moveId) &&
          (slot.averagePercent ?? 0) < (idealAverage ?? 0) &&
          !chosenNames.has(moveNameOf(slot.moveId, compatibility)),
      )
      .sort((left, right) => {
        const leftDamage = moveCategoryOf(left.moveId, compatibility) !== 'Status';
        const rightDamage = moveCategoryOf(right.moveId, compatibility) !== 'Status';
        const leftSame = leftDamage && moveTypeOf(left.moveId, compatibility) === sameType;
        const rightSame = rightDamage && moveTypeOf(right.moveId, compatibility) === sameType;
        return (
          Number(rightSame) - Number(leftSame) ||
          Number(rightDamage) - Number(leftDamage) ||
          (left.averagePercent ?? Number.POSITIVE_INFINITY) - (right.averagePercent ?? Number.POSITIVE_INFINITY)
        );
      });
    const target = replaceable[0];
    if (!target) continue;
    const current = target.averagePercent ?? 0;
    ideal.gainPercent = current > 0 ? Math.round((ideal.averagePercent / current - 1) * 100) : null;
    target.ideal = ideal;
  }
  return slots;
}

/**
 * Perspectiva da equipe: para cada membro da party, vitórias hoje, a jornada até o horizonte, a troca que rende mais
 * no PC e o golpe ideal em cada espaço. Sem item em nenhum momento; desconhecido não vira zero.
 */
async function buildTeamOutlook({snapshot, request, data, texts = null, checkpoint = async () => {}}) {
  const compatibility = data?.compatibility ?? COMPATIBILITY;
  const individuals = snapshot.individuals;
  const assumptions = [];
  const limits = [
    'As vitórias são estimativas de 1 contra 1, no HP cheio e sem crítico; não são garantia de resultado.',
    'Nenhum Pokémon usa item em nenhum momento, para comparar igual com igual.',
  ];
  const referenceLevel = referenceLevelOf(individuals, assumptions);
  const horizonLevel = Math.max(referenceLevel, Math.min(MAX_LEVEL, referenceLevel + HORIZON_LEVELS, request.levelCap ?? MAX_LEVEL));
  const primarySeries = data?.pack && Object.hasOwn(data.pack, 'primarySeries') ? data.pack.primarySeries : undefined;
  const opponentsAt = (level) =>
    request.goal.kind === 'trainer'
      ? trainerOpponents(data.trainers, request.goal.trainerId, {compatibility})
      : pveOpponents(data.trainers, data.series, level, {
          compatibility,
          ...(primarySeries !== undefined ? {primarySeries} : {}),
        });
  const now = prepareOpponents(opponentsAt(referenceLevel), assumptions);
  const future = request.goal.kind === 'trainer' ? now : prepareOpponents(opponentsAt(horizonLevel), assumptions);
  if (horizonLevel <= referenceLevel)
    assumptions.push('O level cap não permitiu horizonte acima do nível de referência; a jornada para no nível atual.');
  if (request.goal.kind === 'trainer') assumptions.push('O mesmo time do treinador é usado hoje e no horizonte.');

  const assessed = assessEligibility(individuals, compatibility);
  const party = assessed.eligible
    .filter((entry) => entry.individual.location.container === 'party')
    .sort((left, right) => left.individual.location.slot - right.individual.location.slot)
    .slice(0, 6);
  const excluded = assessed.excluded.filter((entry) => {
    const individual = individuals.find((candidate) => candidate.uuid === entry.uuid);
    return individual?.location.container === 'party';
  });
  const pcEntries = assessed.eligible
    .filter((entry) => entry.individual.location.container === 'pc')
    .sort(
      (left, right) =>
        (right.individual.level ?? 0) - (left.individual.level ?? 0) || (left.individual.uuid < right.individual.uuid ? -1 : 1),
    );
  const pcLimited = pcEntries.length > MAX_PC;
  const pc = pcEntries.slice(0, MAX_PC);
  if (pcLimited)
    limits.push(`O PC tinha ${pcEntries.length} Pokémon avaliáveis; só os ${MAX_PC} de maior nível entraram na busca de troca.`);

  const cache = newCache();
  const rowFor = async (entry) => {
    await checkpoint();
    const individual = entry.individual;
    const current = individual.speciesId;
    const form = individual.formId;
    const today = evaluateAt(entry, current, individual.level, now, data, compatibility, cache);
    const chain = evolutionChain(entry, horizonLevel, future, data, compatibility, cache);
    const final = chain.length > 0 ? chain[chain.length - 1] : settleAt(current, form, individual.level);
    const memberHorizon = Math.max(horizonLevel, individual.level);
    const horizon = evaluateAt(entry, final.speciesId, memberHorizon, future, data, compatibility, cache);
    const steps = [
      {
        kind: 'hoje',
        speciesId: current,
        formId: form,
        level: individual.level,
        wins: today ? countWins(today.wins) : 0,
        total: now.length,
      },
    ];
    for (const step of chain) {
      const evaluated = evaluateAt(
        entry,
        step.speciesId,
        step.level,
        step.level <= referenceLevel ? now : future,
        data,
        compatibility,
        cache,
      );
      const opponents = step.level <= referenceLevel ? now : future;
      steps.push({
        kind: 'evolução',
        speciesId: step.speciesId,
        formId: step.formId,
        level: step.level,
        wins: evaluated ? countWins(evaluated.wins) : 0,
        total: opponents.length,
      });
    }
    if (steps[steps.length - 1].level < memberHorizon) {
      steps.push({
        kind: 'horizonte',
        speciesId: final.speciesId,
        formId: final.formId,
        level: memberHorizon,
        wins: horizon ? countWins(horizon.wins) : 0,
        total: future.length,
      });
    }
    const todayWins = today ? today.wins : now.map(() => false);
    const futureWins = horizon ? horizon.wins : future.map(() => false);
    const riseLevel = chain[0]?.level ?? memberHorizon;
    const slots =
      horizon === null
        ? Array.from({length: MAX_MOVES}, () => ({moveId: null, averagePercent: null, ideal: null}))
        : moveSlots(entry, final.speciesId, memberHorizon, riseLevel, horizon.pokemon, future, texts, data, compatibility, cache);
    const moves = individual.equippedMovesKnown === true ? slots : slots.map(() => ({moveId: null, averagePercent: null, ideal: null}));
    return {
      entry,
      todayWins,
      futureWins,
      horizonWins: countWins(futureWins),
      final,
      memberHorizon,
      chain,
      futureLength: future.length,
      member: {
        uuid: individual.uuid,
        speciesId: current,
        formId: form,
        level: individual.level,
        wins: todayWins,
        steps,
        next: null,
        stay: null,
        moves,
      },
    };
  };

  const rows = [];
  for (const entry of party) rows.push(await rowFor(entry));
  const pcRows = [];
  for (const entry of pc) {
    const row = await rowFor(entry);
    pcRows.push(row);
  }

  // Vaga livre na party: primeiro traz do PC quem mais ajuda hoje e no horizonte.
  const usedPc = new Set();
  const fills = [];
  const partySize = individuals.filter((individual) => individual.location.container === 'party').length;
  const addedValue = (row) =>
    teamValue([...rows, ...fills, row].map((entry) => entry.todayWins)) +
    teamValue([...rows, ...fills, row].map((entry) => entry.futureWins));
  while (partySize + fills.length < 6) {
    const best = pcRows
      .filter((row) => !usedPc.has(row.entry.individual.uuid) && countWins(row.todayWins) + row.horizonWins > 0)
      .map((row) => ({row, value: addedValue(row), wins: countWins(row.todayWins) + row.horizonWins}))
      .sort((left, right) => right.value - left.value || right.wins - left.wins)[0];
    if (!best) break;
    fills.push(best.row);
    usedPc.add(best.row.entry.individual.uuid);
  }

  // Troca: substitui um membro pelo Pokémon do PC que mais melhora a cobertura no horizonte, sem derrubar a de hoje.
  const swapped = new Map();
  const withSwaps = () => [...rows, ...fills].map((row) => swapped.get(row.entry.individual.uuid) ?? row);
  const nowVectors = () => withSwaps().map((row) => row.todayWins);
  const futureVectors = () => withSwaps().map((row) => row.futureWins);
  for (let round = 0; round < rows.length; round += 1) {
    const currentFuture = futureVectors();
    const currentNow = nowVectors();
    const baseValue = teamValue(currentFuture);
    const baseCover = coverage(currentNow);
    let best = null;
    for (const candidate of pcRows) {
      if (usedPc.has(candidate.entry.individual.uuid)) continue;
      for (const [index, row] of rows.entries()) {
        if (swapped.has(row.entry.individual.uuid)) continue;
        const nextFuture = currentFuture.slice();
        nextFuture[index] = candidate.futureWins;
        const gain = teamValue(nextFuture) - baseValue;
        const nextNow = currentNow.slice();
        nextNow[index] = candidate.todayWins;
        const coverDrop = baseCover - coverage(nextNow);
        if (!swapAccepted(gain, coverDrop)) continue;
        const key = {index, candidate, gain};
        if (
          !best ||
          gain > best.gain ||
          (gain === best.gain &&
            (candidate.entry.individual.uuid < best.candidate.entry.individual.uuid ||
              (candidate.entry.individual.uuid === best.candidate.entry.individual.uuid && index < best.index)))
        )
          best = key;
      }
    }
    if (!best) break;
    swapped.set(rows[best.index].entry.individual.uuid, best.candidate);
    usedPc.add(best.candidate.entry.individual.uuid);
  }

  const members = [...rows, ...fills].map((row) => {
    const individual = row.entry.individual;
    const member = {...row.member, fromPc: fills.includes(row)};
    const nextBase = {
      speciesId: row.final.speciesId,
      formId: row.final.formId,
      level: row.chain[0]?.level ?? individual.level,
      wins: row.horizonWins,
      total: row.futureLength,
    };
    const substitute = swapped.get(individual.uuid);
    if (substitute) {
      member.next = {
        kind: 'troca',
        uuid: substitute.entry.individual.uuid,
        speciesId: substitute.final.speciesId,
        formId: substitute.final.formId,
        level: substitute.entry.individual.level,
        wins: substitute.horizonWins,
        total: substitute.futureLength,
      };
      member.stay = {
        kind: 'horizonte',
        speciesId: row.final.speciesId,
        formId: row.final.formId,
        level: row.memberHorizon,
        wins: row.horizonWins,
        total: row.futureLength,
      };
      return member;
    }
    const first = row.chain[0];
    if (!first) {
      member.next = {kind: 'mantém', ...nextBase};
      return member;
    }
    if (first.kind === 'item') member.next = {kind: 'item', ...nextBase, itemId: first.itemId};
    else if (first.kind === 'condição') member.next = {kind: 'condição', ...nextBase, text: first.text};
    else member.next = {kind: 'evolui', ...nextBase};
    return member;
  });

  const covered = coverage(rows.map((row) => row.todayWins));
  return {
    referenceLevel,
    horizonLevel,
    opponents: now.map((opponent) => ({id: opponent.id, speciesId: opponent.speciesId, level: opponent.level})),
    members,
    covered,
    excluded,
    assumptions: [...new Set(assumptions)],
    limits: [...new Set(limits)],
  };
}

/** Cadeia só por nível até o horizonte (capturas): cada passo precisa de `level(minLevel=N)` sozinho. */
function levelChain(entry, horizon, data, compatibility) {
  const steps = [];
  let speciesId = entry.individual.speciesId;
  let formId = entry.individual.formId;
  let previousLevel = entry.individual.level;
  for (let depth = 0; depth < MAX_CHAIN; depth += 1) {
    const options = (evolutionsOf(data, speciesId, formId) ?? [])
      .filter((evolution) => evolution.toFormId === 'normal' && lookup(compatibility.species, evolution.to))
      .map((evolution) => ({evolution, step: classifyEvolution(evolution, {entry, horizon, compatibility})}))
      .filter((option) => option.step?.kind === 'evolui');
    if (options.length === 0) break;
    const chosen = options[0];
    const level = Math.max(previousLevel, chosen.step.minLevel ?? previousLevel);
    steps.push({
      speciesId: chosen.evolution.to,
      formId: 'normal',
      level,
    });
    previousLevel = level;
    speciesId = chosen.evolution.to;
    formId = 'normal';
  }
  return steps;
}

module.exports = {
  buildTeamOutlook,
  coverage,
  evaluateAt,
  evolutionChain,
  idealCandidates,
  levelChain,
  moveSlots,
  newCache,
  pokemonFor,
  swapAccepted,
  teamValue,
};
