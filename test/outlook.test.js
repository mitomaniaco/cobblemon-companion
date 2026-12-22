import {createRequire} from 'node:module';
import {describe, expect, it} from 'vitest';

const require = createRequire(import.meta.url);
const {buildTeamOutlook, evaluateAt, idealCandidates, moveSlots, pokemonFor, swapAccepted} = require('../electron/lib/guide/outlook.cjs');
const {pokemonFromSpec} = require('../electron/lib/calc-profile.cjs');
const {baseActorProfile, COMPATIBILITY} = require('../electron/lib/real-damage.cjs');

const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const known = (value) => ({state: 'known', value, provenance: {}});
let counter = 0;

function individual(species, level, moves, {container = 'party', slot = 0, nature = 'cobblemon:modest', ability} = {}) {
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
    observed: {nature, ability: ability ?? COMPATIBILITY.species[speciesId].abilities[0], heldItem: null},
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
  it('evolução por nível dentro do horizonte entra na cadeia; acima não entra', async () => {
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

  it('condição com nível acima do horizonte ou natureza diferente não entra; a troca tem texto próprio', async () => {
    const evolve = async (method, requirement) => {
      const previous = data.evolutions.eevee;
      data.evolutions.eevee = [{to: 'cobblemon:espeon', toFormId: 'normal', method, requirement}];
      const result = await run([individual('eevee', 10, ['tackle'])]);
      data.evolutions.eevee = previous;
      return result.members[0].next;
    };
    expect((await evolve('level_up', 'level(minLevel=45); time_range(range=day)')).kind).toBe('mantém');
    expect((await evolve('level_up', 'properties(target=nature=adamant)')).kind).toBe('mantém');
    expect((await evolve('trade', 'none')).text).toMatch(/troca com outro jogador/i);
  });

  it('golpes não capturados não viram espaço livre com sugestão', async () => {
    const result = await run([{...individual('charmander', 10, ['scratch']), equippedMovesKnown: false}]);
    for (const member of result.members) expect(member.moves.every((slot) => slot.ideal === null)).toBe(true);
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
      ...[1, 2, 3, 4, 5].map((slot) => individual('bidoof', 1, ['tackle'], {slot})),
      individual('pikachu', 85, ['thunderbolt'], {container: 'pc', slot: 0}),
    ]);
    const weak = result.members.find((member) => member.next.kind === 'troca');
    expect(result.members).toHaveLength(6);
    expect(weak?.speciesId).toBe('cobblemon:bidoof');
    expect(weak?.next).toMatchObject({kind: 'troca', speciesId: 'cobblemon:pikachu'});
    expect(weak?.stay).toMatchObject({kind: 'horizonte'});
    expect(swapAccepted(3, 1)).toBe(true);
    expect(swapAccepted(2, 0)).toBe(false);
    expect(swapAccepted(5, 2)).toBe(false);
  });

  it('vaga livre da party recebe quem ajuda do PC, sem troca e sem contar na cobertura da party', async () => {
    const party = [individual('bidoof', 1, ['tackle'], {slot: 0})];
    const pc = [
      individual('pikachu', 85, ['thunderbolt'], {container: 'pc', slot: 0}),
      individual('bidoof', 1, ['tackle'], {container: 'pc', slot: 1}),
    ];
    const alone = await run(party);
    const result = await run([...party, ...pc]);
    expect(result.members.map((member) => [member.speciesId, member.fromPc])).toEqual([
      ['cobblemon:bidoof', false],
      ['cobblemon:pikachu', true],
    ]);
    expect(result.members.every((member) => member.next.kind !== 'troca')).toBe(true);
    expect(result.covered).toBe(alone.covered);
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

  it('usa a habilidade do indivíduo hoje; a primeira compatível fica para a forma evoluída', () => {
    const arcanine = individual('arcanine', 50, ['flamethrower'], {ability: 'cobblemon:flashfire'});
    const arcanineEntry = {
      individual: arcanine,
      profile: baseActorProfile(arcanine, COMPATIBILITY),
      known: {equipped: ['cobblemon:flamethrower'], learned: []},
    };
    expect(pokemonFor(arcanineEntry, 'cobblemon:arcanine', 50, COMPATIBILITY)?.ability).toBe('Flash Fire');
    const growlithe = individual('growlithe', 30, ['flamethrower'], {ability: 'cobblemon:flashfire'});
    const growlitheEntry = {
      individual: growlithe,
      profile: baseActorProfile(growlithe, COMPATIBILITY),
      known: {equipped: ['cobblemon:flamethrower'], learned: []},
    };
    const firstArcanine = COMPATIBILITY.abilities[COMPATIBILITY.species['cobblemon:arcanine'].abilities[0]];
    expect(pokemonFor(growlitheEntry, 'cobblemon:arcanine', 40, COMPATIBILITY)?.ability).toBe(firstArcanine);
  });

  it('cadeia para antes de condição que não é o primeiro passo e nunca desce de nível', async () => {
    const chainData = {
      ...data,
      evolutions: {
        ...data.evolutions,
        gastly: [{to: 'cobblemon:haunter', toFormId: 'normal', method: 'level_up', requirement: 'level(minLevel=25)'}],
        haunter: [
          {
            to: 'cobblemon:gengar',
            toFormId: 'normal',
            method: 'level_up',
            requirement: 'friendship(amount=160); time_range(range=night)',
          },
        ],
      },
    };
    const result = await buildTeamOutlook({
      snapshot: {individuals: [individual('gastly', 18, ['tackle'])]},
      request: {sources: [], goal: {kind: 'trainer', trainerId: trainer.id}, levelCap: null},
      data: chainData,
      texts,
    });
    const member = result.members[0];
    const evolutionSteps = member.steps.filter((step) => step.kind === 'evolução');
    expect(evolutionSteps.map((step) => [step.speciesId, step.level])).toEqual([['cobblemon:haunter', 25]]);
    for (const [index, step] of member.steps.entries()) {
      if (index > 0) expect(step.level).toBeGreaterThanOrEqual(member.steps[index - 1].level);
    }
    expect(member.next).toMatchObject({kind: 'evolui', speciesId: 'cobblemon:haunter', level: 25});
  });

  it('pedra com contexto de bioma continua item e o selo mostra só a pedra', async () => {
    const stoneData = {
      ...data,
      evolutions: {
        ...data.evolutions,
        pikachu: [
          {
            to: 'cobblemon:raichu',
            toFormId: 'normal',
            method: 'item_interact',
            requirement: 'requiredContext=cobblemon:thunder_stone; biome(biomeCondition=#cobblemon:is_plains)',
          },
        ],
      },
    };
    const result = await buildTeamOutlook({
      snapshot: {individuals: [individual('pikachu', 20, ['thunderbolt'])]},
      request: {sources: [], goal: {kind: 'trainer', trainerId: trainer.id}, levelCap: null},
      data: stoneData,
      texts,
    });
    expect(result.members[0].next).toMatchObject({kind: 'item', itemId: 'cobblemon:thunder_stone'});
  });

  it('habilidade com imunidade muda o resultado de hoje', async () => {
    const makeEntry = (ability) => {
      const mon = individual('arcanine', 50, ['flamethrower'], {ability});
      return {
        individual: mon,
        profile: baseActorProfile(mon, COMPATIBILITY),
        known: {equipped: ['cobblemon:flamethrower'], learned: []},
      };
    };
    const ivs = Object.fromEntries(STATS.map((stat) => [stat, 31]));
    const evs = Object.fromEntries(STATS.map((stat) => [stat, 0]));
    const opponent = {
      id: 'o#0',
      speciesId: 'cobblemon:charizard',
      level: 70,
      pokemon: pokemonFromSpec({
        species: {name: 'Charizard'},
        level: 70,
        nature: 'Modest',
        ability: 'Blaze',
        ivs,
        evs,
      }),
      moves: [{name: 'Flamethrower'}],
    };
    const cache = () => ({percents: new Map(), ids: new WeakMap(), nextId: 0});
    const flash = evaluateAt(makeEntry('cobblemon:flashfire'), 'cobblemon:arcanine', 50, [opponent], data, COMPATIBILITY, cache());
    const intimidate = evaluateAt(makeEntry('cobblemon:intimidate'), 'cobblemon:arcanine', 50, [opponent], data, COMPATIBILITY, cache());
    expect(flash?.wins[0]).toBe(true);
    expect(intimidate?.wins[0]).toBe(false);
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
