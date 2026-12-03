import {createRequire} from 'node:module';
import {describe, expect, it} from 'vitest';

const require = createRequire(import.meta.url);
const {buildTeamOutlook, idealCandidates, moveSlots, swapAccepted} = require('../electron/lib/guide/outlook.cjs');
const {pokemonFromSpec} = require('../electron/lib/calc-profile.cjs');
const {COMPATIBILITY} = require('../electron/lib/real-damage.cjs');

const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const known = (value) => ({state: 'known', value, provenance: {}});
let counter = 0;

function individual(species, level, moves, {container = 'party', slot = 0, nature = 'cobblemon:modest'} = {}) {
  const speciesId = `cobblemon:${species}`;
  counter += 1;
  const evs = Object.fromEntries(STATS.map((stat) => [stat, known(0)]));
  const ivs = Object.fromEntries(STATS.map((stat) => [stat, known(31)]));
  const hyper = Object.fromEntries(STATS.map((stat) => [stat, known(null)]));
  return {
    uuid: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    speciesId,
    formId: 'normal',
    level,
    location: container === 'party' ? {container, slot} : {container, box: 1, boxName: null, slot},
    equippedMoves: moves.map((id) => ({id: `cobblemon:${id}`, pp: 20, ppUps: 0})),
    equippedMovesKnown: true,
    learnedMoves: [],
    learnedMovesKnown: true,
    observed: {nature, ability: COMPATIBILITY.species[speciesId].abilities[0], heldItem: null},
    battleStats: {ivs, evs, hyperTrainedIvs: hyper},
  };
}

const trainer = {
  id: 'test:outlook',
  name: 'Teste',
  format: 'singles',
  team: [
    {
      speciesId: 'cobblemon:venusaur',
      level: 30,
      moves: ['cobblemon:leafstorm'],
      ability: 'cobblemon:overgrow',
      nature: 'cobblemon:bold',
      heldItem: null,
      aspects: [],
    },
    {
      speciesId: 'cobblemon:floatzel',
      level: 55,
      moves: ['cobblemon:surf'],
      ability: 'cobblemon:swiftswim',
      nature: 'cobblemon:jolly',
      heldItem: null,
      aspects: [],
    },
  ],
};

const data = {
  compatibility: COMPATIBILITY,
  pack: {primarySeries: null, capabilities: {levelCap: true}},
  learnsets: {
    charmander: {
      levelUp: [
        {level: 1, moveId: 'cobblemon:scratch'},
        {level: 4, moveId: 'cobblemon:ember'},
        {level: 12, moveId: 'cobblemon:flamethrower'},
      ],
    },
    charmeleon: {levelUp: [{level: 1, moveId: 'cobblemon:scratch'}]},
    charizard: {
      levelUp: [
        {level: 1, moveId: 'cobblemon:flamethrower'},
        {level: 12, moveId: 'cobblemon:wingattack'},
        {level: 36, moveId: 'cobblemon:airslash'},
      ],
    },
    gloom: {levelUp: [{level: 1, moveId: 'cobblemon:leafstorm'}]},
    vileplume: {levelUp: [{level: 1, moveId: 'cobblemon:leafstorm'}]},
    bellossom: {levelUp: [{level: 1, moveId: 'cobblemon:leafstorm'}]},
    eevee: {levelUp: [{level: 1, moveId: 'cobblemon:tackle'}]},
    espeon: {levelUp: [{level: 1, moveId: 'cobblemon:psychic'}]},
    umbreon: {levelUp: [{level: 1, moveId: 'cobblemon:crunch'}]},
    bidoof: {levelUp: [{level: 1, moveId: 'cobblemon:tackle'}]},
    pikachu: {
      levelUp: [
        {level: 1, moveId: 'cobblemon:tackle'},
        {level: 1, moveId: 'cobblemon:thunderbolt'},
      ],
    },
    garchomp: {levelUp: [{level: 1, moveId: 'cobblemon:earthquake'}]},
  },
  evolutions: {
    charmander: [{to: 'cobblemon:charmeleon', toFormId: 'normal', method: 'level_up', requirement: 'level(minLevel=16)'}],
    charmeleon: [{to: 'cobblemon:charizard', toFormId: 'normal', method: 'level_up', requirement: 'level(minLevel=36)'}],
    gloom: [
      {to: 'cobblemon:vileplume', toFormId: 'normal', method: 'item_interact', requirement: 'requiredContext=cobblemon:leaf_stone'},
      {to: 'cobblemon:bellossom', toFormId: 'normal', method: 'level_up', requirement: 'friendship(amount=160); time_range(range=day)'},
    ],
    eevee: [{to: 'cobblemon:espeon', toFormId: 'normal', method: 'level_up', requirement: 'friendship(amount=160); time_range(range=day)'}],
  },
  forms: {},
  trainers: [trainer],
  series: {},
};

const texts = {
  moves: {
    flamethrower: {pp: 15, accuracy: 100, description: null},
    wingattack: {pp: 35, accuracy: 100, description: null},
    airslash: {pp: 15, accuracy: 95, description: null},
    tackle: {pp: 35, accuracy: 100, description: null},
    thunderbolt: {pp: 15, accuracy: 100, description: null},
    leafstorm: {pp: 5, accuracy: 90, description: null},
    surf: {pp: 15, accuracy: 100, description: null},
  },
  abilities: {},
};

const run = (individuals, {levelCap = null, goal = {kind: 'trainer', trainerId: trainer.id}, checkpoint} = {}) =>
  buildTeamOutlook({
    snapshot: {individuals},
    request: {sources: [], goal, levelCap},
    data,
    texts,
    ...(checkpoint ? {checkpoint} : {}),
  });

describe('perspectiva da equipe', () => {
  it('evolução por nível dentro do horizonte entra na cadeia; acima nÃ£o entra', async () => {
    const low = individual('charmander', 10, ['scratch']);
    const result = await run([low]);
    const [member] = result.members;
    expect(result.horizonLevel).toBe(20);
    expect(member.steps.map((step) => [step.kind, step.level])).toEqual([
      ['hoje', 10],
      ['evolução', 16],
      ['horizonte', 20],
    ]);
    expect(member.next).toMatchObject({kind: 'evolui', speciesId: 'cobblemon:charmeleon', level: 16});
    const high = await run([individual('charmander', 30, ['scratch'])]);
    expect(high.horizonLevel).toBe(40);
    expect(high.members[0].next).toMatchObject({kind: 'evolui', speciesId: 'cobblemon:charizard', level: 30});
    expect(high.members[0].steps.map((step) => step.speciesId)).toEqual([
      'cobblemon:charmander',
      'cobblemon:charmeleon',
      'cobblemon:charizard',
      'cobblemon:charizard',
    ]);
  });

  it('pedra vira item com o id; amizade vira condição com texto', async () => {
    const gloom = await run([individual('gloom', 10, ['leafstorm'])]);
    expect(gloom.members[0].next).toMatchObject({kind: 'item', itemId: 'cobblemon:leaf_stone'});
    const eevee = await run([individual('eevee', 10, ['tackle'])]);
    expect(eevee.members[0].next.kind).toBe('condição');
    expect(eevee.members[0].next.text).toMatch(/amizade/i);
    expect(eevee.members[0].next.text).toMatch(/horário/i);
  });

  it('golpe de nível baixo da forma nova fica disponível com origem evolução', () => {
    const entry = {
      individual: individual('charmander', 10, ['scratch']),
      profile: {
        species: {name: 'Charmander', abilities: ['blaze']},
        level: 10,
        nature: 'Modest',
        ability: 'Blaze',
        ivs: Object.fromEntries(STATS.map((stat) => [stat, 31])),
        evs: Object.fromEntries(STATS.map((stat) => [stat, 0])),
      },
      known: {equipped: ['cobblemon:scratch'], learned: []},
    };
    const candidates = idealCandidates(entry, 'cobblemon:charizard', 40, 16, data, COMPATIBILITY);
    expect(candidates.get('Wing Attack')).toMatchObject({source: 'evolução', level: 16});
    expect(candidates.get('Air Slash')).toMatchObject({source: 'nível', level: 36});
    expect(candidates.get('Flamethrower')).toMatchObject({source: 'nível', level: 12});
    expect(candidates.get('Scratch')).toMatchObject({source: 'sabe', level: null});
  });

  it('troca aceita quando o PC melhora o horizonte e recusada quando derruba a cobertura', async () => {
    const result = await run([
      individual('charizard', 40, ['flamethrower'], {slot: 0}),
      individual('bidoof', 1, ['tackle'], {slot: 1}),
      individual('pikachu', 85, ['thunderbolt'], {container: 'pc', slot: 0}),
    ]);
    const weak = result.members.find((member) => member.speciesId === 'cobblemon:bidoof');
    expect(weak?.next).toMatchObject({kind: 'troca', speciesId: 'cobblemon:pikachu'});
    expect(weak?.stay).toMatchObject({kind: 'horizonte'});
    expect(swapAccepted(3, 1)).toBe(true);
    expect(swapAccepted(2, 0)).toBe(false);
    expect(swapAccepted(5, 2)).toBe(false);
  });

  it('golpe novo fica no espaço do mesmo tipo; fora do catálogo nunca é trocado; ganho nulo sem dano', () => {
    const profile = {
      species: {name: 'Charizard', abilities: ['blaze']},
      level: 50,
      nature: 'Modest',
      ability: 'Blaze',
      ivs: Object.fromEntries(STATS.map((stat) => [stat, 31])),
      evs: Object.fromEntries(STATS.map((stat) => [stat, 0])),
    };
    const entry = {
      individual: individual('charizard', 50, ['ember', 'tackle', 'scratch', 'nao_existe']),
      profile,
      known: {equipped: ['cobblemon:ember', 'cobblemon:tackle', 'cobblemon:scratch', 'cobblemon:nao_existe'], learned: []},
    };
    const pokemon = pokemonFromSpec({...profile, item: ''});
    const opponents = [
      {id: 'o#0', pokemon: pokemonFromSpec({...profile, species: {name: 'Venusaur'}, level: 40, ability: 'Overgrow'}), moves: []},
    ];
    const slots = moveSlots(entry, 'cobblemon:charizard', 50, 36, pokemon, opponents, texts, data, COMPATIBILITY, {
      percents: new Map(),
      ids: new WeakMap(),
      nextId: 0,
    });
    expect(slots[0].moveId).toBe('cobblemon:ember');
    expect(slots[0].ideal?.moveId).toBe('cobblemon:flamethrower');
    expect(slots[3].moveId).toBe('cobblemon:nao_existe');
    expect(slots[3].averagePercent).toBeNull();
    expect(slots[3].ideal).toBeNull();

    const pikachuProfile = {...profile, species: {name: 'Pikachu', abilities: ['static']}, ability: 'Static'};
    const pikachu = pokemonFromSpec({...pikachuProfile, item: ''});
    const groundopponent = pokemonFromSpec({...profile, species: {name: 'Garchomp'}, level: 40, ability: 'Sand Veil'});
    const noDamage = moveSlots(
      {
        individual: individual('pikachu', 50, ['thunderbolt', 'thunderbolt', 'thunderbolt', 'thunderbolt']),
        profile: pikachuProfile,
        known: {
          equipped: ['cobblemon:thunderbolt', 'cobblemon:thunderbolt', 'cobblemon:thunderbolt', 'cobblemon:thunderbolt'],
          learned: [],
        },
      },
      'cobblemon:pikachu',
      50,
      50,
      pikachu,
      [{id: 'o#1', pokemon: groundopponent, moves: []}],
      texts,
      data,
      COMPATIBILITY,
      {percents: new Map(), ids: new WeakMap(), nextId: 0},
    );
    expect(noDamage[0].averagePercent).toBe(0);
    expect(noDamage[0].ideal?.gainPercent).toBeNull();
  });

  it('level cap limita o horizonte, mas nunca abaixo do nível de referência', async () => {
    const base = individual('charmander', 30, ['scratch']);
    expect((await run([base], {levelCap: 25})).horizonLevel).toBe(30);
    expect((await run([base], {levelCap: 32})).horizonLevel).toBe(32);
    expect((await run([base], {levelCap: null})).horizonLevel).toBe(40);
  });

  it('wins alinhado aos adversários e covered confere com os vetores', async () => {
    const result = await run([individual('charizard', 40, ['flamethrower']), individual('bidoof', 1, ['tackle'], {slot: 1})]);
    expect(result.opponents).toHaveLength(2);
    for (const member of result.members) expect(member.wins).toHaveLength(result.opponents.length);
    const covered = result.opponents.filter((_, index) => result.members.some((member) => member.wins[index])).length;
    expect(result.covered).toBe(covered);
  });

  it('objetivo treinador usa o mesmo time nos dois momentos', async () => {
    const result = await run([individual('charmander', 10, ['scratch'])]);
    expect(result.opponents).toHaveLength(2);
    const horizon = result.members[0].steps.find((step) => step.kind === 'horizonte');
    expect(horizon?.total).toBe(2);
  });

  it('cancelamento interrompe a montagem', async () => {
    await expect(
      run([individual('charmander', 10, ['scratch'])], {
        checkpoint: async () => {
          throw new Error('cancelado');
        },
      }),
    ).rejects.toThrow('cancelado');
  });

  it('demonstração real: 6 membros, 30 adversários e menos de 60 s', async () => {
    const pack = require('../electron/lib/pack-registry.cjs').getPack('all-the-mons');
    const snapshot = require('../electron/lib/demo-source.cjs').loadDemoSnapshot();
    const started = Date.now();
    const result = await buildTeamOutlook({
      snapshot,
      request: {sources: [], goal: {kind: 'pve'}, levelCap: null},
      data: pack.loadGuideData(),
      texts: pack.loadTexts(),
    });
    const elapsed = Date.now() - started;
    console.log(`OUTLOOK_DEMO_MS ${elapsed}`);
    expect(result.members).toHaveLength(6);
    expect(result.opponents).toHaveLength(30);
    for (const member of result.members) expect(member.wins).toHaveLength(30);
    expect(elapsed).toBeLessThan(60_000);
  }, 120_000);
});
