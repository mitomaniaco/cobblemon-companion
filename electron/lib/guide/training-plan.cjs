'use strict';

const calc = require('@smogon/calc');
const {pokemonFromSpec} = require('../calc-profile.cjs');
const {COMPATIBILITY, baseActorProfile} = require('../real-damage.cjs');
const {knownMoves} = require('./eligibility.cjs');
const {lookup} = require('./opponents.cjs');
const {referenceLevelOf} = require('./engine.cjs');
const {learnsetOf} = require('./forms.cjs');
const {usableSpawns} = require('./capture-plan.cjs');

const generation = calc.Generations.get(9);
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const MAX_TEAM = 6;
const MAX_SOURCES = 3;
const MAX_SOURCE_SPAWNS = 4;
const SOURCE_EV_MIN = 100;
const EV_STAT_MAX = 252;
const EV_TOTAL_MAX = 510;
const LIMITS = Object.freeze([
  'O nível-alvo nunca passa do level cap informado; sem cap, não há nível-alvo.',
  'Não lê inventário (vitaminas, itens de EV, bottle caps) nem a experiência atual: esforço de subida não é estimado.',
  'Os golpes consideram só o aprendizado por nível da espécie atual, sem evolução.',
  'As fontes de EV são espécies comuns com spawn natural conhecido até o nível de referência; encontros raros, eventos e condições especiais ficam de fora.',
]);

/** Papel do membro: ataque pelo lado em que os golpes equipados e os ideais do guia mais pesam (físicos contra especiais), com os aprendidos só quando não há ideais; velocidade ou resistência pelos atributos base. */
function roleOf(individual, known, compatibility = COMPATIBILITY, useful = null) {
  const species = generation.species.get(calc.toID(lookup(compatibility.species, individual.speciesId)?.name ?? ''));
  if (!species) return null;
  const base = species.baseStats;
  let physical = 0;
  let special = 0;
  const counts = new Set();
  const ideals = useful === null ? [] : [...useful];
  const moves = [...known.equipped, ...(ideals.length > 0 ? ideals : known.learned)];
  const types = species.types ?? [];
  for (const id of moves) {
    if (counts.has(id) || !Object.hasOwn(compatibility.moves, id)) continue;
    counts.add(id);
    const move = generation.moves.get(calc.toID(compatibility.moves[id].name));
    if (!move) continue;
    // Golpe do próprio tipo pesa mais: Pikachu tem ideais físicos e especiais, mas os elétricos são especiais.
    const weight = types.includes(move.type) ? 1.5 : 1;
    if (move.category === 'Physical') physical += weight;
    else if (move.category === 'Special') special += weight;
  }
  const side = physical !== special ? (physical > special ? 'atk' : 'spa') : base.atk >= base.spa ? 'atk' : 'spa';
  const offense = base[side];
  const bulk = base.hp + base.def + base.spd;
  let role;
  if (bulk >= 3 * offense) role = 'resistência';
  else if (base.spe >= 110 && base.spe >= offense) role = 'velocidade';
  else role = side === 'atk' ? 'atacante-físico' : 'atacante-especial';
  return {role, side, base};
}

function targetEvs(role, side, base) {
  if (role === 'resistência')
    return base.def >= base.spd ? {hp: EV_STAT_MAX, def: EV_STAT_MAX, spd: 6} : {hp: EV_STAT_MAX, spd: EV_STAT_MAX, def: 6};
  if (role === 'velocidade') return {spe: EV_STAT_MAX, [side]: EV_STAT_MAX, hp: 6};
  return {[side]: EV_STAT_MAX, spe: EV_STAT_MAX, hp: 6};
}

function currentEvsOf(individual) {
  const current = {};
  let unknown = false;
  for (const stat of STATS) {
    const fact = individual.battleStats?.evs?.[stat];
    if (fact?.state === 'known' && Number.isSafeInteger(fact.value)) current[stat] = fact.value;
    else {
      current[stat] = null;
      unknown = true;
    }
  }
  return {current, unknown};
}

/** Atributo real hoje e com 252 de EV nele, no nível atual, com os IVs e a natureza do indivíduo; `null` se faltar dado. */
function statsOf(individual, compatibility = COMPATIBILITY) {
  try {
    const profile = baseActorProfile(individual, compatibility);
    const stats = {};
    for (const stat of STATS) {
      const now = pokemonFromSpec({...profile, evs: profile.evs}).stats[stat];
      const max = pokemonFromSpec({...profile, evs: {...profile.evs, [stat]: EV_STAT_MAX}}).stats[stat];
      if (!Number.isSafeInteger(now) || !Number.isSafeInteger(max)) return null;
      stats[stat] = {now, max};
    }
    return stats;
  } catch {
    return null;
  }
}

const slugOf = (speciesId) => speciesId.replace(/^[^:]+:/, '');
const publicSpawnOf = ({weight: _weight, ...spawn}) => spawn;

/**
 * Espécies que rendem o EV de cada atributo principal, na ordem do protótipo: maior rendimento, depois maior peso
 * de spawn, depois slug. Só spawn comum, com nível conhecido que caiba no nível de referência, sem bloco próximo,
 * sem estrutura e com pelo menos um bioma. O próprio membro nunca é fonte.
 */
function evSources(individual, suggested, context) {
  const {compatibility = COMPATIBILITY, evYields, spawns, referenceLevel} = context;
  if (!evYields || !spawns || !Number.isSafeInteger(referenceLevel)) return [];
  const ownSlug = slugOf(individual.speciesId);
  const sources = [];
  for (const [stat, target] of Object.entries(suggested)) {
    if (target < SOURCE_EV_MIN || !STATS.includes(stat)) continue;
    const candidates = [];
    for (const [slug, entries] of Object.entries(spawns.pools.species)) {
      if (slug === ownSlug) continue;
      const speciesId = `cobblemon:${slug}`;
      if (!lookup(compatibility.species, speciesId)) continue;
      const amount = evYields[slug]?.[stat];
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const usable = usableSpawns(entries, spawns.biomes, {
        accept: (entry) =>
          entry.bucket === 'common' &&
          entry.level.min <= referenceLevel &&
          !(entry.condition.neededNearbyBlocks?.length > 0) &&
          !(entry.condition.structures?.length > 0),
      }).filter((spawn) => spawn.biomeIds.length > 0);
      if (usable.length === 0) continue;
      candidates.push({slug, amount, weight: Math.max(...usable.map((spawn) => spawn.weight)), spawns: usable});
    }
    candidates.sort((left, right) => right.amount - left.amount || right.weight - left.weight || (left.slug < right.slug ? -1 : 1));
    for (const candidate of candidates.slice(0, MAX_SOURCES)) {
      sources.push({
        speciesId: `cobblemon:${candidate.slug}`,
        stat,
        amount: candidate.amount,
        spawns: candidate.spawns.slice(0, MAX_SOURCE_SPAWNS).map(publicSpawnOf),
      });
    }
  }
  return sources;
}

function evPlanOf(individual, known, context, useful = null) {
  const compatibility = context.compatibility ?? COMPATIBILITY;
  const profile = roleOf(individual, known, compatibility, useful);
  const {current, unknown} = currentEvsOf(individual);
  if (!profile) {
    return {
      role: 'atacante-físico',
      status: 'não-determinado',
      reason: 'espécie sem dados de atributos base: o papel não pode ser determinado',
      currentEvs: current,
      suggestedEvs: {},
      sources: [],
      stats: null,
    };
  }
  const {role, side, base} = profile;
  if (unknown) {
    return {
      role,
      status: 'não-determinado',
      reason: 'algum EV atual não foi capturado; desconhecido não vira zero, então não há distribuição fechada',
      currentEvs: current,
      suggestedEvs: {},
      sources: [],
      stats: null,
    };
  }
  const suggested = targetEvs(role, side, base);
  const total = Object.values(suggested).reduce((sum, value) => sum + value, 0);
  if (total > EV_TOTAL_MAX || Object.values(suggested).some((value) => value > EV_STAT_MAX))
    throw new Error('distribuição de EVs fora dos limites');
  const missing = Object.entries(suggested).filter(([stat, value]) => current[stat] < value);
  const reached = missing.length === 0;
  const names = {hp: 'HP', atk: 'Ataque', def: 'Defesa', spa: 'Ataque Especial', spd: 'Defesa Especial', spe: 'Velocidade'};
  const list = Object.entries(suggested)
    .map(([stat, value]) => `${value} em ${names[stat]}`)
    .join(', ');
  return {
    role,
    status: 'sugerido',
    reason: `${reached ? 'EVs já atingem a sugestão' : 'Sugestão'} para o papel ${role}: ${list}.`,
    currentEvs: current,
    suggestedEvs: suggested,
    sources: evSources(individual, suggested, context),
    stats: statsOf(individual, compatibility),
  };
}

function movesOnTheWay(data, individual, target, useful, compatibility = COMPATIBILITY) {
  const output = [];
  const seen = new Set();
  for (const move of learnsetOf(data, individual.speciesId, individual.formId)?.levelUp ?? []) {
    if (move.level <= individual.level || move.level > target || seen.has(move.moveId)) continue;
    const isUseful = useful.has(move.moveId);
    if (!isUseful && !Object.hasOwn(compatibility.moves, move.moveId)) continue;
    seen.add(move.moveId);
    output.push({moveId: move.moveId, level: move.level, useful: isUseful});
  }
  return output.sort((left, right) => left.level - right.level || (left.moveId < right.moveId ? -1 : 1));
}

function memberPlan(individual, useful, levelCap, capOrigin, data, context) {
  const compatibility = context.compatibility ?? COMPATIBILITY;
  const known = knownMoves(individual, compatibility);
  const base = {uuid: individual.uuid, speciesId: individual.speciesId, level: individual.level, levelCap, capOrigin};
  const evs = evPlanOf(individual, known, context, useful);
  if (!Number.isSafeInteger(individual.level)) {
    return {...base, targetLevel: null, targetNote: 'nível não capturado', moves: [], evs};
  }
  if (levelCap === null) return {...base, targetLevel: null, targetNote: 'cap não determinado', moves: [], evs};
  if (individual.level >= levelCap) {
    return {...base, targetLevel: individual.level, targetNote: `já no cap ${levelCap}; não suba mais`, moves: [], evs};
  }
  return {
    ...base,
    targetLevel: levelCap,
    targetNote: `subir do nível ${individual.level} até o cap ${levelCap} (informado)`,
    moves: movesOnTheWay(data, individual, levelCap, useful, compatibility),
    evs,
  };
}

/**
 * Treino até o level cap: nível-alvo (nunca acima do cap), golpes por nível no caminho, EVs coerentes com o papel,
 * fontes de EV do modpack (quando há `evYields`) e o atributo real hoje e no 252. Cap desconhecido não gera alvo;
 * EV desconhecido não vira zero.
 */
async function buildTrainingPlan({snapshot, request, data, checkpoint = async () => {}}) {
  const compatibility = data?.compatibility ?? COMPATIBILITY;
  const team = request.team;
  if (!Array.isArray(team) || team.length < 1 || team.length > MAX_TEAM) throw new Error(`o time precisa ter de 1 a ${MAX_TEAM} membros`);
  const levelCap = request.levelCap ?? null;
  if (levelCap !== null && !(Number.isSafeInteger(levelCap) && levelCap >= 1 && levelCap <= 100))
    throw new Error('levelCap precisa ser inteiro de 1 a 100 ou nulo');
  const capOrigin = request.capOrigin;
  if (capOrigin !== 'informado' && capOrigin !== 'desconhecida') throw new Error('capOrigin inválido');
  if ((capOrigin === 'informado') !== (levelCap !== null)) throw new Error('capOrigin e levelCap não combinam');
  const context = {
    compatibility,
    evYields: data?.evYields ?? null,
    spawns: data?.spawns ?? null,
    referenceLevel: referenceLevelOf(snapshot.individuals, []),
  };
  const seen = new Set();
  const members = [];
  for (const member of team) {
    await checkpoint();
    if (seen.has(member.uuid)) throw new Error(`membro repetido no time: ${member.uuid}`);
    seen.add(member.uuid);
    const individual = snapshot.individuals.find((candidate) => candidate.uuid === member.uuid);
    if (!individual) throw new Error(`membro ${member.uuid} não está no snapshot atual`);
    members.push(memberPlan(individual, new Set(member.usefulMoveIds ?? []), levelCap, capOrigin, data, context));
  }
  return {
    members,
    assumptions: [
      'O papel de cada membro vem dos atributos base e dos golpes equipados mais os ideais do guia (físicos contra especiais); os aprendidos só entram sem ideais.',
      'EVs sugeridos são o total desejado por atributo (252 por atributo, 510 no total), não o que falta somar.',
      'Os golpes marcados como úteis são os que o guia recomendou para o objetivo.',
      'As fontes de EV são as espécies comuns do modpack que rendem o atributo; o app não sabe quais você já derrotou.',
    ],
    limits: [...LIMITS],
  };
}

module.exports = {buildTrainingPlan};
