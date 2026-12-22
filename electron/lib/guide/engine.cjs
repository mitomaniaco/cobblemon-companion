'use strict';

const calc = require('@smogon/calc');
const {damageDetail, damageRange, pokemonFromSpec} = require('../calc-profile.cjs');
const {cobblemonItemId, heldItemCatalogKey} = require('../item-id.cjs');
const {COMPATIBILITY} = require('../real-damage.cjs');
const {assessEligibility} = require('./eligibility.cjs');
const {lookup, pveOpponents, trainerOpponents} = require('./opponents.cjs');
const {learnsetOf} = require('./forms.cjs');

const generation = calc.Generations.get(9);
const MAX_MOVES = 4;
const CANDIDATE_POOL = 8;
const MAX_TEAM = 6;
const MAX_ACQUIRE = 3;
const MIN_ACQUIRE_GAIN = 5;
const LIMITS = Object.freeze([
  'Singles; "vence" = 1 contra 1 com HP cheio e dano médio; "segura" = entra na troca, leva o maior acerto do adversário e ainda vence no pior caso (menor dano nosso, maior dele; empate de Speed perde); sem IA do RCT, críticos ou precisão; golpes de status só viram dica; campo neutro.',
]);
const DANGER_SHARE = 0.5;
const REDUNDANCY_BONUS = 0.5;
const FAST_BONUS = 0.1;
const PIVOT_BONUS = 0.5;
const PIVOT_HOLDS = 2;
const TIP_LIMIT = 2;
const BURN_IMMUNE = new Set([
  'guts',
  'flareboost',
  'waterveil',
  'waterbubble',
  'thermalexchange',
  'comatose',
  'purifyingsalt',
  'magicbounce',
]);
const PARALYSIS_IMMUNE = new Set(['limber', 'comatose', 'purifyingsalt', 'voltabsorb', 'lightningrod', 'motordrive', 'magicbounce']);
const FIXED_ITEMS = Object.freeze(['choiceband', 'choicespecs', 'choicescarf', 'lifeorb', 'expertbelt', 'assaultvest', 'focussash']);
const TYPE_ITEMS = Object.freeze({
  Normal: 'silkscarf',
  Fire: 'charcoal',
  Water: 'mysticwater',
  Electric: 'magnet',
  Grass: 'miracleseed',
  Ice: 'nevermeltice',
  Fighting: 'blackbelt',
  Poison: 'poisonbarb',
  Ground: 'softsand',
  Flying: 'sharpbeak',
  Psychic: 'twistedspoon',
  Bug: 'silverpowder',
  Rock: 'hardstone',
  Ghost: 'spelltag',
  Dragon: 'dragonfang',
  Dark: 'blackglasses',
  Steel: 'metalcoat',
  Fairy: 'fairyfeather',
});
const toId = (name) => calc.toID(name);

function heldItemKey(heldItem, compatibility = COMPATIBILITY) {
  return heldItemCatalogKey(heldItem, compatibility);
}

function itemName(key, compatibility = COMPATIBILITY) {
  return key === null ? '' : compatibility.items[key].name;
}

// --- Matchup ---------------------------------------------------------------------------------------------------

function turnsToKnockOut(percent) {
  return percent > 0 ? Math.max(1, Math.ceil(100 / percent - 1e-9)) : Number.POSITIVE_INFINITY;
}

function effectiveSpeed(pokemon) {
  return pokemon.item === 'Choice Scarf' ? Math.floor(pokemon.stats.spe * 1.5) : pokemon.stats.spe;
}

/** Resultado de um confronto: quem derruba antes vence; empate de turnos vai para quem tem maior Speed efetiva. */
function matchupOutcome(ourPercent, theirPercent, ourSpeed, theirSpeed) {
  const ourTurns = turnsToKnockOut(ourPercent);
  const theirTurns = turnsToKnockOut(theirPercent);
  const wins = ourTurns < theirTurns || (ourTurns === theirTurns && ourSpeed > theirSpeed);
  const margin = ourTurns === theirTurns ? 0 : theirTurns - ourTurns;
  const score = wins ? 1 + 0.5 * Math.min(1, margin / 3) : 0;
  return {wins, ourTurns, theirTurns, score};
}

/**
 * "Segura": o membro entra na troca levando o maior acerto do adversário (`theirMaxPercent`) e ainda vence usando o menor
 * dano dele (`ourMinPercent`). Empate de turnos vai para quem tem maior Speed; empate de Speed perde.
 */
function holdsOutcome(ourMinPercent, theirMaxPercent, ourSpeed, theirSpeed) {
  if (ourMinPercent <= 0) return false;
  const hpAfterSwitch = 100 - theirMaxPercent;
  if (hpAfterSwitch <= 0) return false;
  const ourTurns = turnsToKnockOut(ourMinPercent);
  const theirTurns = theirMaxPercent > 0 ? Math.max(1, Math.ceil(hpAfterSwitch / theirMaxPercent - 1e-9)) : Number.POSITIVE_INFINITY;
  return ourTurns < theirTurns || (ourTurns === theirTurns && ourSpeed > theirSpeed);
}

/** Faixa de dano de um golpe em % do HP do alvo (HP cheio, sem crítico). */
function percentRange(attacker, defender, moveName, field) {
  const {min, max, targetHP} = damageRange(attacker, defender, moveName, field);
  return {min: (min / targetHP) * 100, max: (max / targetHP) * 100, avg: ((min + max) / 2 / targetHP) * 100};
}

function averagePercent(attacker, defender, moveName, field) {
  return percentRange(attacker, defender, moveName, field).avg;
}

// Golpes cujo dano ignora a tabela de tipos (dano fixo) ou que a alteram por conta própria: sem 0 de dano, o rótulo
// de eficácia seria uma afirmação que o cálculo não sustenta, então fica desconhecido (null).
const TYPE_CHART_OVERRIDE_MOVES = new Set([
  'seismictoss',
  'nightshade',
  'dragonrage',
  'sonicboom',
  'finalgambit',
  'freezedry',
  'flyingpress',
  'steelroller',
  'thousandarrows',
]);
const ZERO_DAMAGE_NOT_IMMUNITY = new Set(['steelroller']);
const EFFECTIVENESS_STEPS = new Set([0, 0.25, 0.5, 1, 2, 4]);

/**
 * Eficácia do golpe contra o adversário (0, ¼, ½, 1, 2 ou 4), no mesmo passo e do mesmo cálculo do dano, para o rótulo
 * nunca contradizer o número. Dano máximo 0 num golpe de dano é ×0, seja por tipo ou por habilidade (Levitate, Wonder Guard…),
 * salvo Steel Roller, que falha sem terreno e não tem imunidade. Com dano, vale a tabela de tipos do calc sobre o tipo final
 * do golpe; null quando a tabela não explica o resultado (golpe de dano fixo ou de tabela própria, ou tabela dizendo ×0
 * com dano — Scrappy contra Ghost).
 */
function effectivenessOf(detail, moveId, defender, compatibility = COMPATIBILITY) {
  if (detail.moveCategory === 'Status') return null;
  const name = toId(compatibility.moves[moveId].name);
  if (detail.max === 0 && !ZERO_DAMAGE_NOT_IMMUNITY.has(name)) return 0;
  if (TYPE_CHART_OVERRIDE_MOVES.has(name)) return null;
  const chart = generation.types.get(toId(detail.moveType));
  if (!chart) return null;
  let multiplier = 1;
  for (const type of defender.types) multiplier *= chart.effectiveness[type] ?? 1;
  return multiplier > 0 && EFFECTIVENESS_STEPS.has(multiplier) ? multiplier : null;
}

/** Faixa de dano (% do HP do alvo, HP cheio, sem crítico) e eficácia de cada golpe contra um adversário. */
function damagePercents(pokemon, opponentPokemon, moveIds, compatibility = COMPATIBILITY) {
  return moveIds.map((moveId) => {
    const detail = damageDetail(pokemon, opponentPokemon, compatibility.moves[moveId].name);
    return {
      moveId,
      minPercent: roundOne((detail.min / detail.targetHP) * 100),
      maxPercent: roundOne((detail.max / detail.targetHP) * 100),
      effectiveness: effectivenessOf(detail, moveId, opponentPokemon, compatibility),
    };
  });
}

/** Melhor dano médio (em % do HP do alvo) dos golpes do adversário contra o nosso Pokémon. */
function theirBestPercents(opponents, pokemon) {
  return opponents.map((opponent) => {
    let best = 0;
    for (const move of opponent.moves) best = Math.max(best, averagePercent(opponent.pokemon, pokemon, move.name));
    return best;
  });
}

/** Golpe do adversário que mais machuca este membro, com a faixa em % do HP; nulo quando nenhum causa dano. */
function theirBestMove(opponent, pokemon) {
  let best = null;
  for (const move of opponent.moves ?? []) {
    let range;
    try {
      range = percentRange(opponent.pokemon, pokemon, move.name);
    } catch {
      continue;
    }
    if (!Number.isFinite(range.avg) || range.avg <= 0) continue;
    if (best === null || range.avg > best.average) {
      best = {
        average: range.avg,
        moveId: move.id,
        minPercent: roundOne(range.min),
        maxPercent: roundOne(range.max),
      };
    }
  }
  if (best === null) return null;
  return {moveId: best.moveId, minPercent: best.minPercent, maxPercent: best.maxPercent};
}

function ourPercentTable(opponents, pokemon, moveIds, compatibility = COMPATIBILITY) {
  const table = new Map();
  for (const moveId of moveIds) {
    const name = compatibility.moves[moveId].name;
    table.set(
      moveId,
      opponents.map((opponent) => averagePercent(pokemon, opponent.pokemon, name)),
    );
  }
  return table;
}

function evaluateSet(table, moveIds, theirs, opponents, pokemon) {
  const ourSpeed = effectiveSpeed(pokemon);
  const outcomes = opponents.map((opponent, index) => {
    let best = 0;
    let bestMoveId = null;
    for (const moveId of moveIds) {
      const value = table.get(moveId)[index];
      if (value > best) {
        best = value;
        bestMoveId = moveId;
      }
    }
    return {...matchupOutcome(best, theirs[index], ourSpeed, effectiveSpeed(opponent.pokemon)), moveId: bestMoveId};
  });
  return {
    outcomes,
    wins: outcomes.filter((outcome) => outcome.wins).length,
    score: outcomes.reduce((sum, outcome) => sum + outcome.score, 0),
  };
}

function combinations(items, size) {
  const output = [];
  const walk = (start, chosen) => {
    if (chosen.length === size) {
      output.push([...chosen]);
      return;
    }
    for (let index = start; index < items.length; index += 1) {
      chosen.push(items[index]);
      walk(index + 1, chosen);
      chosen.pop();
    }
  };
  walk(0, []);
  return output;
}

// --- Item e golpes de um indivíduo -----------------------------------------------------------------------------

function stabItemKey(profile, moveIds, table, compatibility = COMPATIBILITY) {
  const speciesTypes = generation.species.get(toId(profile.species.name))?.types ?? [];
  let bestType = null;
  let bestTotal = -1;
  for (const moveId of moveIds) {
    const type = generation.moves.get(toId(compatibility.moves[moveId].name))?.type;
    if (!type || !speciesTypes.includes(type)) continue;
    const total = table.get(moveId).reduce((sum, value) => sum + value, 0);
    if (total > bestTotal) {
      bestTotal = total;
      bestType = type;
    }
  }
  return bestType ? (TYPE_ITEMS[bestType] ?? null) : null;
}

function itemCandidates(profile, currentKey, moveIds, table, compatibility = COMPATIBILITY) {
  const keys = new Set(FIXED_ITEMS);
  if (generation.species.get(toId(profile.species.name))?.nfe) keys.add('eviolite');
  const stab = stabItemKey(profile, moveIds, table, compatibility);
  if (stab) keys.add(stab);
  if (currentKey) keys.add(currentKey);
  return [...keys].filter((key) => Object.hasOwn(compatibility.items, key) && key !== currentKey);
}

/** Melhor conjunto de golpes e item para um indivíduo contra os adversários. */
function optimizeMember(entry, opponents, compatibility = COMPATIBILITY) {
  const {individual, profile, known} = entry;
  const currentKey = heldItemKey(individual.observed.heldItem, compatibility);
  const base = pokemonFromSpec({...profile, item: itemName(currentKey, compatibility)});

  const knownIds = [...new Set([...known.equipped, ...known.learned])];
  const candidateIds = knownIds.filter((id) => Object.hasOwn(compatibility.moves, id));
  const baseTable = ourPercentTable(opponents, base, candidateIds, compatibility);
  const total = (id) => baseTable.get(id).reduce((sum, value) => sum + value, 0);
  const pool = [...candidateIds].sort((left, right) => total(right) - total(left) || (left < right ? -1 : 1)).slice(0, CANDIDATE_POOL);
  const baseTheirs = theirBestPercents(opponents, base);

  let chosen = pool.slice(0, MAX_MOVES);
  let evaluated = evaluateSet(baseTable, chosen, baseTheirs, opponents, base);
  for (const combo of combinations(pool, Math.min(MAX_MOVES, pool.length))) {
    const result = evaluateSet(baseTable, combo, baseTheirs, opponents, base);
    if (result.score > evaluated.score + 1e-9) {
      chosen = combo;
      evaluated = result;
    }
  }
  const baseline = evaluated;
  let chosenItem = currentKey;
  let pokemon = base;
  let table = baseTable;
  let theirs = baseTheirs;
  for (const key of itemCandidates(profile, currentKey, chosen, baseTable, compatibility)) {
    const withItem = pokemonFromSpec({...profile, item: itemName(key, compatibility)});
    const itemTable = ourPercentTable(opponents, withItem, chosen, compatibility);
    const itemTheirs = theirBestPercents(opponents, withItem);
    const result = evaluateSet(itemTable, chosen, itemTheirs, opponents, withItem);
    if (result.score > evaluated.score + 1e-9) {
      evaluated = result;
      chosenItem = key;
      pokemon = withItem;
      table = itemTable;
      theirs = itemTheirs;
    }
  }
  return {entry, currentKey, chosen, chosenItem, pokemon, table, theirs, evaluated, baseline, known};
}

// --- Golpes a adquirir -----------------------------------------------------------------------------------------

/** Rotas por golpe; a primeira que existe vence, na ordem nível, TM, tutor, ovo (a mais prática primeiro). */
function learnsetRoutes(learnset, level) {
  const routes = new Map();
  const add = (moveId, route) => {
    if (!routes.has(moveId)) routes.set(moveId, route);
  };
  for (const move of learnset?.levelUp ?? []) if (move.level > level) add(move.moveId, {kind: 'nível', level: move.level});
  for (const moveId of learnset?.tm ?? []) add(moveId, {kind: 'tm', level: null});
  for (const moveId of learnset?.tutor ?? []) add(moveId, {kind: 'tutor', level: null});
  for (const moveId of learnset?.egg ?? []) add(moveId, {kind: 'ovo', level: null});
  return routes;
}

/** Texto curto da rota para a frase `reason` ("nível 45", "TM", "tutor", "ovo"). */
function routeLabel(route) {
  if (route.kind === 'nível') return `nível ${route.level}`;
  return route.kind === 'tm' ? 'TM' : route.kind;
}

function roundOne(value) {
  return Math.round(value * 10) / 10;
}
function acquireSuggestions(result, opponents, data, compatibility = COMPATIBILITY) {
  const {entry, chosen, pokemon, theirs, table} = result;
  const learnset = learnsetOf(data, entry.individual.speciesId, entry.individual.formId);
  if (!learnset) return [];
  const routes = learnsetRoutes(learnset, entry.individual.level);
  const knownIds = new Set([...result.known.equipped, ...result.known.learned]);
  const candidates = [...routes.keys()].filter((id) => Object.hasOwn(compatibility.moves, id) && !knownIds.has(id));
  if (candidates.length === 0) return [];
  const extra = ourPercentTable(opponents, pokemon, candidates, compatibility);
  const all = new Map([...table, ...extra]);
  const baseScore = result.evaluated.score;
  let keep = chosen;
  let replacesMoveId = null;
  if (chosen.length >= MAX_MOVES) {
    // O pior golpe é o que menos faz falta ao conjunto atual.
    let bestWithout = -1;
    for (const moveId of chosen) {
      const rest = chosen.filter((id) => id !== moveId);
      const {score} = evaluateSet(all, rest, theirs, opponents, pokemon);
      if (score > bestWithout) {
        bestWithout = score;
        keep = rest;
        replacesMoveId = moveId;
      }
    }
  }
  const suggestions = [];
  for (const moveId of candidates) {
    const {score} = evaluateSet(all, [...keep, moveId], theirs, opponents, pokemon);
    const gain = ((score - baseScore) / Math.max(baseScore, 1)) * 100;
    if (gain >= MIN_ACQUIRE_GAIN) suggestions.push({moveId, route: routes.get(moveId), replacesMoveId, gainPercent: roundOne(gain)});
  }
  suggestions.sort((left, right) => right.gainPercent - left.gainPercent || (left.moveId < right.moveId ? -1 : 1));
  return suggestions.slice(0, MAX_ACQUIRE).map((suggestion) => {
    const name = compatibility.moves[suggestion.moveId].name;
    const replaced = suggestion.replacesMoveId ? compatibility.moves[suggestion.replacesMoveId]?.name : null;
    const label = routeLabel(suggestion.route);
    const where = replaced ? `${name} (${label}) no lugar de ${replaced}` : `${name} (${label})`;
    return {...suggestion, reason: `${where} melhora o time em ${suggestion.gainPercent}%.`};
  });
}

/**
 * Pior caso de cada confronto: nosso menor dano contra o maior dano do adversário (o melhor golpe dele). "Segura" = entra na troca,
 * leva esse acerto e ainda vence; "age primeiro" = Speed efetiva maior.
 */
function worstCase(result, opponents, compatibility = COMPATIBILITY) {
  const ourSpeed = effectiveSpeed(result.pokemon);
  return opponents.map((opponent, index) => {
    let ourMin = 0;
    for (const moveId of result.chosen) {
      ourMin = Math.max(ourMin, percentRange(result.pokemon, opponent.pokemon, compatibility.moves[moveId].name).min);
    }
    let theirMax = 0;
    let theirMove = null;
    for (const move of opponent.moves) {
      const {max} = percentRange(opponent.pokemon, result.pokemon, move.name);
      if (theirMove === null || max > theirMax) {
        theirMax = max;
        theirMove = move;
      }
    }
    const theirSpeed = effectiveSpeed(opponent.pokemon);
    return {
      holds: result.evaluated.outcomes[index].wins && holdsOutcome(ourMin, theirMax, ourSpeed, theirSpeed),
      faster: ourSpeed > theirSpeed,
      theirMove,
    };
  });
}

/** Para cada adversário, quanto do pool elegível perde para ele: o peso do adversário e se é ameaça. */
function threatsOf(results, opponentCount) {
  return Array.from({length: opponentCount}, (_, index) => {
    const lossShare = results.length === 0 ? 0 : results.filter((r) => !r.evaluated.outcomes[index].wins).length / results.length;
    return {weight: 1 + lossShare, dangerous: lossShare >= DANGER_SHARE};
  });
}

const stripNamespace = (id) => id.replace(/^[^:]+:/, '');

/** Dicas de golpes de status que o membro já conhece, para adversários que ele não segura (no máximo `TIP_LIMIT`). */
function tacticTips(result, opponents, compatibility = COMPATIBILITY) {
  const known = new Set([...result.known.equipped, ...result.known.learned].map(stripNamespace));
  const tips = [];
  for (let index = 0; index < opponents.length && tips.length < TIP_LIMIT; index += 1) {
    if (result.worst[index].holds) continue;
    const opponent = opponents[index];
    const name = speciesName(opponent.speciesId, compatibility);
    const {types} = opponent.pokemon;
    const ability = toId(opponent.pokemon.ability ?? '');
    const {theirMove, faster} = result.worst[index];
    let tip = null;
    if (
      known.has('willowisp') &&
      theirMove &&
      generation.moves.get(toId(theirMove.name))?.category === 'Physical' &&
      !types.includes('Fire') &&
      !BURN_IMMUNE.has(ability)
    ) {
      tip = {moveId: 'cobblemon:willowisp', text: `Will-O-Wisp em ${name}: a queimadura corta pela metade o dano físico dele.`};
    } else if (
      known.has('thunderwave') &&
      !faster &&
      !types.includes('Electric') &&
      !types.includes('Ground') &&
      !PARALYSIS_IMMUNE.has(ability)
    ) {
      tip = {moveId: 'cobblemon:thunderwave', text: `Thunder Wave em ${name}: paralisado, ele fica mais lento que você.`};
    } else {
      const protect = ['protect', 'detect'].find((id) => known.has(id));
      if (protect) {
        const label = protect === 'protect' ? 'Protect' : 'Detect';
        if ((opponent.rawMoveIds ?? []).includes('cobblemon:fakeout')) {
          tip = {moveId: `cobblemon:${protect}`, text: `${label} contra ${name}: bloqueia o Fake Out do primeiro turno.`};
        } else if (ability === 'truant') {
          tip = {
            moveId: `cobblemon:${protect}`,
            text: `${label} contra ${name}: com Truant ele só age a cada dois turnos; proteja-se no turno em que ele ataca.`,
          };
        }
      }
    }
    if (tip) tips.push({opponentId: opponent.id, ...tip});
  }
  return tips;
}

// --- Time ------------------------------------------------------------------------------------------------------

function winSet(result) {
  return new Set(result.evaluated.outcomes.flatMap((outcome, index) => (outcome.wins ? [index] : [])));
}

/** Valor do time: cada adversário coberto vale seu peso; ameaça com segunda resposta, rapidez e um pivô somam bônus. */
function teamValue(members, threats) {
  let value = 0;
  threats.forEach((threat, index) => {
    const checks = members.filter((member) => member.evaluated.outcomes[index].wins).length;
    if (checks === 0) return;
    const holds = members.filter((member) => member.worst[index].holds).length;
    const fast = members.some((member) => member.evaluated.outcomes[index].wins && member.worst[index].faster);
    const redundant = threat.dangerous && (holds >= 1 || checks >= 2);
    value += threat.weight * (1 + (redundant ? REDUNDANCY_BONUS : 0) + (fast ? FAST_BONUS : 0));
  });
  if (members.some((member) => member.worst.filter((w) => w.holds).length >= PIVOT_HOLDS)) value += PIVOT_BONUS;
  return value;
}

/**
 * Guloso por cobertura de adversários. Empate de cobertura: valor do time (peso das ameaças, redundância nas ameaças,
 * pivô e Speed); depois quem já estava na recomendação anterior do mesmo objetivo (`previousTeamUuids`), para o time
 * não trocar de membros sem ganho; depois a pontuação.
 */
function pickTeam(results, threats, previousTeamUuids = []) {
  let remaining = results.map((result) => ({result, wins: winSet(result)}));
  const covered = new Set();
  const team = [];
  const EPSILON = 1e-9;
  while (team.length < MAX_TEAM && remaining.length > 0) {
    let bestIndex = 0;
    let bestKey = null;
    remaining.forEach((candidate, index) => {
      const union = new Set([...covered, ...candidate.wins]).size;
      const inPrevious = previousTeamUuids.includes(candidate.result.entry.individual.uuid);
      const key = [union, teamValue([...team, candidate.result], threats), inPrevious ? 1 : 0, candidate.result.evaluated.score];
      let better = bestKey === null;
      if (!better) {
        if (key[0] !== bestKey[0]) better = key[0] > bestKey[0];
        else if (Math.abs(key[1] - bestKey[1]) > EPSILON) better = key[1] > bestKey[1];
        else if (key[2] !== bestKey[2]) better = key[2] > bestKey[2];
        else if (Math.abs(key[3] - bestKey[3]) > EPSILON) better = key[3] > bestKey[3];
        else better = candidate.result.entry.individual.uuid < remaining[bestIndex].result.entry.individual.uuid;
      }
      if (better) {
        bestIndex = index;
        bestKey = key;
      }
    });
    const [picked] = remaining.splice(bestIndex, 1);
    for (const index of picked.wins) covered.add(index);
    team.push(picked.result);
    // Cláusula de Espécie: elimina qualquer outro indivíduo da mesma espécie
    const pickedSpeciesId = picked.result.entry.individual.speciesId;
    remaining = remaining.filter((c) => c.result.entry.individual.speciesId !== pickedSpeciesId);
  }
  return {team, coveredCount: Math.min(covered.size, threats.length)};
}

// --- Saída -----------------------------------------------------------------------------------------------------

function speciesName(speciesId, compatibility = COMPATIBILITY) {
  return lookup(compatibility.species, speciesId)?.name ?? speciesId;
}

function memberReason(result, opponents, compatibility = COMPATIBILITY) {
  const outcomes = result.evaluated.outcomes;
  const best = outcomes
    .map((outcome, index) => ({outcome, index}))
    .filter(({outcome}) => outcome.wins)
    .sort((left, right) => right.outcome.score - left.outcome.score || left.index - right.index)
    .map(({index}) => speciesName(opponents[index].speciesId, compatibility));
  const names = [...new Set(best)].slice(0, 2);
  const detail = names.length > 0 ? ` (melhor contra ${names.join(', ')})` : '';
  const holds = result.worst.filter((w) => w.holds).length;
  const fasterWins = result.worst.filter((w, index) => w.faster && outcomes[index].wins).length;
  const holdsText = holds > 0 ? ` e segura ${holds} na troca` : '';
  const fasterText = fasterWins > 0 ? ` Age primeiro em ${fasterWins} desses confrontos.` : '';
  return `${speciesName(result.entry.individual.speciesId, compatibility)} entra porque vence ${result.evaluated.wins} de ${opponents.length} adversários${holdsText}${detail}.${fasterText}`;
}

function itemSummary(result, compatibility = COMPATIBILITY) {
  const heldItem = result.entry.individual.observed.heldItem;
  if (result.chosenItem === result.currentKey) {
    return {id: heldItem, status: heldItem === null ? 'nenhum' : 'tem', reason: 'Mantém o item atual.'};
  }
  const name = itemName(result.chosenItem, compatibility);
  const id = cobblemonItemId(result.chosenItem, name);
  return {
    id,
    status: id === heldItem ? 'tem' : 'obter',
    reason:
      result.evaluated.wins > result.baseline.wins
        ? `${name} aumenta as vitórias de ${result.baseline.wins} para ${result.evaluated.wins}.`
        : `${name} mantém as ${result.evaluated.wins} vitórias e amplia a margem dos confrontos.`,
  };
}

function memberMoves(result, compatibility = COMPATIBILITY) {
  const equipped = new Set(result.known.equipped);
  const moves = result.chosen.map((id) => ({id, evaluated: true, source: equipped.has(id) ? 'equipado' : 'aprendido'}));
  // Slots que sobram mantêm os golpes equipados que o catálogo não cobre; eles não entram no cálculo.
  for (const id of result.known.equipped) {
    if (moves.length >= MAX_MOVES) break;
    if (!Object.hasOwn(compatibility.moves, id) && !moves.some((move) => move.id === id)) {
      moves.push({id, evaluated: false, source: 'equipado'});
    }
  }
  return moves;
}

function referenceLevelOf(individuals, assumptions) {
  const levelsOf = (list) => list.map((individual) => individual.level).filter((level) => Number.isSafeInteger(level));
  const party = levelsOf(individuals.filter((individual) => individual.location.container === 'party'));
  if (party.length > 0) return Math.max(...party);
  const all = levelsOf(individuals);
  if (all.length === 0) throw new Error('nenhum indivíduo com nível conhecido');
  assumptions.push('A party está vazia; o nível de referência é o maior nível do PC.');
  return Math.max(...all);
}

function prepareOpponents(plan, assumptions) {
  const opponents = [];
  const rejected = [];
  for (const opponent of plan.opponents) {
    try {
      opponents.push({...opponent, pokemon: pokemonFromSpec(opponent.spec)});
    } catch {
      rejected.push(`${opponent.speciesId} (${opponent.id})`);
    }
  }
  assumptions.push(...plan.assumptions);
  if (rejected.length > 0) assumptions.push(`Adversários recusados pelo motor de cálculo: ${rejected.join(', ')}.`);
  if (opponents.length === 0) throw new Error('nenhum adversário avaliável para este objetivo');
  return opponents;
}

/**
 * Level cap do RCT contra treinador: o treinador só luta se NENHUM Pokémon da party passa do cap (`TrainerMob#canBattleAgainst`;
 * Issue #142). Por isso, em objetivo de treinador com cap conhecido, quem passa do cap sai do time. PvE geral não aplica o cap.
 */
function applyLevelCap({eligible, excluded}, goal, levelCap, individuals, assumptions, respectLevelCap = true, hasLevelCap = true) {
  if (goal.kind !== 'trainer' || !hasLevelCap) return {eligible, excluded, overCapEntries: []};
  if (!Number.isSafeInteger(levelCap)) {
    assumptions.push(
      'O level cap não foi informado e não foi considerado: o time pode conter Pokémon acima do cap, que o treinador do RCT não aceita enfrentar.',
    );
    return {eligible, excluded, overCapEntries: []};
  }
  const within = eligible.filter((entry) => entry.individual.level <= levelCap);
  const above = eligible.filter((entry) => entry.individual.level > levelCap);
  if (!respectLevelCap) {
    assumptions.push(
      `O level cap (${levelCap}) está ignorado a seu pedido: o time é o ideal independente do nível; quem passa do cap precisa baixar o nível ou ir para o PC antes da luta.`,
    );
    return {eligible, excluded, overCapEntries: above};
  }
  const aboveInParty = individuals.filter((individual) => individual.location.container === 'party' && individual.level > levelCap);
  if (aboveInParty.length > 0) {
    assumptions.push(
      `O treinador do RCT não luta se qualquer Pokémon da party passar do level cap (${levelCap}), mesmo fora do time: guarde no PC os ${aboveInParty.length} acima do cap antes da batalha.`,
    );
  }
  return {
    eligible: within,
    overCapEntries: [],
    excluded: [...excluded, ...above.map((entry) => ({uuid: entry.individual.uuid, reason: `acima do level cap (${levelCap})`}))],
  };
}

/** Membros do time acima do cap quando o toggle está desligado: só aviso, sem exclusão. */
function overCapOf(members, overEntries, levelCap) {
  const over = new Set(overEntries.map((entry) => entry.individual.uuid));
  return members
    .filter((member) => over.has(member.uuid))
    .map((member) => ({
      uuid: member.uuid,
      speciesId: member.speciesId,
      level: member.level,
      levelCap,
      text: `Nível ${member.level} acima do level cap (${levelCap}): baixe o nível para ${levelCap} antes da luta ou guarde no PC.`,
    }));
}

/**
 * Monta o guia: time de até 6 indivíduos (party + PC), com golpes, item e explicação, para o objetivo pedido.
 * `checkpoint` é chamado entre indivíduos e pode ceder o laço de eventos ou lançar para cancelar.
 */
async function buildGuide({
  snapshot,
  goal,
  data,
  levelCap = null,
  respectLevelCap = true,
  previousTeamUuids = [],
  checkpoint = async () => {},
}) {
  const compatibility = data?.compatibility ?? COMPATIBILITY;
  const hasLevelCap = data?.pack?.capabilities?.levelCap !== false;
  const primarySeries = data?.pack && Object.hasOwn(data.pack, 'primarySeries') ? data.pack.primarySeries : undefined;
  const assumptions = [];
  const individuals = snapshot.individuals;
  const referenceLevel = referenceLevelOf(individuals, assumptions);
  const plan =
    goal.kind === 'trainer'
      ? trainerOpponents(data.trainers, goal.trainerId, {compatibility})
      : pveOpponents(data.trainers, data.series, referenceLevel, {
          compatibility,
          ...(primarySeries !== undefined ? {primarySeries} : {}),
        });
  const opponents = prepareOpponents(plan, assumptions);

  const assessed = assessEligibility(individuals, compatibility);
  const {eligible, excluded, overCapEntries} = applyLevelCap(
    assessed,
    goal,
    levelCap,
    individuals,
    assumptions,
    respectLevelCap,
    hasLevelCap,
  );
  const results = [];
  for (const entry of eligible) {
    await checkpoint();
    const optimized = optimizeMember(entry, opponents, compatibility);
    optimized.worst = worstCase(optimized, opponents, compatibility);
    results.push(optimized);
  }
  const threats = threatsOf(results, opponents.length);
  const {team} = pickTeam(results, threats, previousTeamUuids);
  if (team.length < MAX_TEAM) {
    assumptions.push(`Só ${eligible.length} indivíduo(s) elegível(is) entre party e PC; o time tem ${team.length} membro(s).`);
  }
  assumptions.push('Itens sugeridos não são verificados no inventário: o app não sabe se você os tem.');

  const members = [];
  for (const result of team) {
    await checkpoint();
    const {individual} = result.entry;
    members.push({
      uuid: individual.uuid,
      speciesId: individual.speciesId,
      level: individual.level,
      reason: memberReason(result, opponents, compatibility),
      moves: memberMoves(result, compatibility),
      item: itemSummary(result, compatibility),
      matchups: result.evaluated.outcomes.map((outcome, index) => ({
        opponentId: opponents[index].id,
        outcome: outcome.wins ? 'vence' : 'perde',
        holds: result.worst[index].holds,
        faster: result.worst[index].faster,
        ourTurns: outcome.ourTurns,
        theirTurns: outcome.theirTurns,
        moveId: outcome.moveId,
        theirBest: theirBestMove(opponents[index], result.pokemon),
        damage: damagePercents(result.pokemon, opponents[index].pokemon, result.chosen, compatibility),
      })),
      acquire: acquireSuggestions(result, opponents, data, compatibility),
      tips: tacticTips(result, opponents, compatibility),
    });
  }

  return {
    goal,
    referenceLevel,
    opponents: opponents.map(({id, speciesId, level, trainerId}, index) => ({
      id,
      speciesId,
      level,
      trainerId,
      dangerous: threats[index].dangerous,
    })),
    team: members,
    excluded,
    overCap: overCapOf(members, overCapEntries, levelCap),
    assumptions,
    limits: [...LIMITS],
  };
}

module.exports = {
  buildGuide,
  LIMITS,
  averagePercent,
  effectiveSpeed,
  holdsOutcome,
  matchupOutcome,
  pickTeam,
  prepareOpponents,
  referenceLevelOf,
};
