import {createRequire} from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';

const require = createRequire(import.meta.url);
const {buildPackContext, getPack, listAvailablePacks, resolveActivePackId} = require('../electron/lib/pack-registry.cjs');
const {listConfiguredProfiles, readConfiguredPackId, selectConfiguredProfile} = require('../electron/lib/save-source.cjs');
const {COMPATIBILITY, calculateRealDamage} = require('../electron/lib/real-damage.cjs');
const {deriveProgressLevelCap, guideNextGoal, listGuideTrainers} = require('../electron/lib/guide/trainers.cjs');
const {buildGuide} = require('../electron/lib/guide/engine.cjs');
const {buildCapturePlan} = require('../electron/lib/guide/capture-plan.cjs');
const {readGuideProgressFromConfig} = require('../electron/lib/progress.cjs');

const tempDirs = new Set();
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const facts = (value) =>
  Object.fromEntries(STATS.map((stat) => [stat, {state: 'known', value, provenance: {sourceKind: 'party', nbtPath: stat}}]));

afterEach(() => {
  for (const dir of tempDirs) fs.rmSync(dir, {recursive: true, force: true});
  tempDirs.clear();
});

function createTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.add(dir);
  return dir;
}

function createSyntheticPack(rootDir, packId, overrides = {}) {
  const packDir = path.join(rootDir, packId);
  fs.mkdirSync(path.join(packDir, 'guide'), {recursive: true});
  fs.mkdirSync(path.join(packDir, 'spawns'), {recursive: true});

  const catalog = {
    schemaVersion: 2,
    ruleset: {
      id: `${packId}-ruleset-v1`,
      cobblemonVersion: '1.5.2+1.20.1',
      showdownVersion: '13',
      calcVersion: '0.11.0',
      sourceSha256: {showdownZip: 'a'.repeat(64)},
    },
    species: {
      'cobblemon:blastoise': COMPATIBILITY.species['cobblemon:blastoise'],
      'cobblemon:charizard': COMPATIBILITY.species['cobblemon:charizard'],
      'cobblemon:swampert': COMPATIBILITY.species['cobblemon:swampert'],
    },
    moves: {
      'cobblemon:surf': COMPATIBILITY.moves['cobblemon:surf'],
      surf: COMPATIBILITY.moves.surf,
      'cobblemon:watergun': COMPATIBILITY.moves['cobblemon:watergun'],
      watergun: COMPATIBILITY.moves.watergun,
      'cobblemon:flamethrower': COMPATIBILITY.moves['cobblemon:flamethrower'],
      flamethrower: COMPATIBILITY.moves.flamethrower,
    },
    items: {
      mysticwater: COMPATIBILITY.items.mysticwater,
    },
    abilities: {
      torrent: COMPATIBILITY.abilities.torrent,
      'cobblemon:torrent': COMPATIBILITY.abilities['cobblemon:torrent'],
      blaze: COMPATIBILITY.abilities.blaze,
      'cobblemon:blaze': COMPATIBILITY.abilities['cobblemon:blaze'],
    },
    natures: {
      hardy: COMPATIBILITY.natures.hardy,
      'cobblemon:hardy': COMPATIBILITY.natures['cobblemon:hardy'],
      modest: COMPATIBILITY.natures.modest,
      'cobblemon:modest': COMPATIBILITY.natures['cobblemon:modest'],
    },
    ...overrides.catalog,
  };

  const descriptor = {
    schemaVersion: 1,
    id: packId,
    name: 'Synthetic Sunlit Pack',
    minecraftVersion: '1.20.1',
    loader: 'forge',
    cobblemonVersion: '1.5.2+1.20.1',
    showdownVersion: '13',
    rulesetId: `${packId}-ruleset-v1`,
    primarySeries: null,
    capabilities: {campaign: false, levelCap: false, pikaStar: false, catchLevelRule: false},
    ...overrides.descriptor,
  };

  const trainers = [
    {
      id: 'rctmod:boss_high',
      name: 'Boss High',
      format: 'singles',
      team: [
        {
          speciesId: 'cobblemon:charizard',
          level: 50,
          ability: 'blaze',
          nature: 'hardy',
          moves: ['cobblemon:flamethrower'],
          ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31},
          evs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0},
        },
      ],
    },
    {
      id: 'rctmod:trainer_low',
      name: 'Trainer Low',
      format: 'singles',
      team: [
        {
          speciesId: 'cobblemon:charizard',
          level: 30,
          ability: 'blaze',
          nature: 'hardy',
          moves: ['cobblemon:flamethrower'],
          ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31},
          evs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0},
        },
      ],
    },
  ];

  fs.writeFileSync(path.join(packDir, 'pack.json'), JSON.stringify(descriptor, null, 2));
  fs.writeFileSync(path.join(packDir, 'combat-compatibility.json'), JSON.stringify(catalog, null, 2));
  fs.writeFileSync(path.join(packDir, 'guide', 'trainers.json'), JSON.stringify(trainers));
  fs.writeFileSync(path.join(packDir, 'guide', 'series.json'), JSON.stringify({}));
  fs.writeFileSync(path.join(packDir, 'guide', 'campaign.json'), JSON.stringify({}));
  fs.writeFileSync(
    path.join(packDir, 'guide', 'learnsets.json'),
    JSON.stringify({
      swampert: {levelUp: [{level: 1, moveId: 'cobblemon:surf'}], tm: [], tutor: [], egg: []},
    }),
  );
  fs.writeFileSync(path.join(packDir, 'guide', 'evolutions.json'), JSON.stringify({}));
  fs.writeFileSync(path.join(packDir, 'guide', 'forms.json'), JSON.stringify({}));
  fs.writeFileSync(path.join(packDir, 'guide', 'advancements.json'), JSON.stringify({}));
  fs.writeFileSync(path.join(packDir, 'guide', 'texts.json'), JSON.stringify({moves: {}, abilities: {}}));
  fs.writeFileSync(
    path.join(packDir, 'spawns', 'spawn-pools.json'),
    JSON.stringify({
      species: {
        swampert: [
          {
            type: 'pokemon',
            bucket: 'common',
            position: 'grounded',
            weight: 10,
            level: {min: 28, max: 35},
            condition: {biomes: ['minecraft:swamp']},
          },
        ],
      },
    }),
  );
  fs.writeFileSync(
    path.join(packDir, 'spawns', 'biomes.json'),
    JSON.stringify({names: {'minecraft:swamp': 'Pântano'}, tags: {}, incompleteTags: {}}),
  );
  fs.writeFileSync(
    path.join(packDir, 'spawns', 'capture-rules.json'),
    JSON.stringify({
      outOfBattle: null,
      pikaStar: null,
      species: {swampert: {labels: [], pikaStarRegions: null}},
    }),
  );

  return getPack(packId, {packsRoot: rootDir, allowedIds: [packId]});
}

describe('pack-registry e capabilities por modpack', () => {
  it('carrega o perfil all-the-mons registrado e monta PackContext completo', () => {
    const pack = getPack('all-the-mons');
    expect(pack.meta.id).toBe('all-the-mons');
    expect(pack.meta.capabilities).toEqual({campaign: true, levelCap: true, pikaStar: true, catchLevelRule: true});
    expect(listAvailablePacks()).toEqual([
      {id: 'all-the-mons', name: 'All the Mons'},
      {id: 'society-sunlit-cobblemon', name: 'Society: Sunlit Cobblemon'},
    ]);

    const context = buildPackContext('all-the-mons');
    expect(context.pack.id).toBe('all-the-mons');
    expect(context.catalog.ruleset.id).toBe(pack.meta.rulesetId);
    expect(Object.keys(context.catalog.species).length).toBeGreaterThan(900);
    expect(context.campaign.radicalred.stages.length).toBeGreaterThan(0);
    expect(Object.keys(context.texts.moves).length).toBeGreaterThan(100);
    expect(context.evolutionLines.charmander.map((stage) => stage.speciesId)).toEqual([
      'cobblemon:charmander',
      'cobblemon:charmeleon',
      'cobblemon:charizard',
    ]);
    expect(context.evolutionLines.gloom.some((stage) => stage.itemId !== null)).toBe(true);
    expect(context.evolutionLines.machamp.at(-1)).toMatchObject({speciesId: 'cobblemon:machamp', condition: 'troca'});
  });

  it('recusa perfil fora da allowlist ou catálogo com rulesetId divergente (fail-closed)', () => {
    expect(() => getPack('modpack-desconhecido')).toThrow(/não suportado/i);

    const rootDir = createTempDir('pack-mismatch-');
    expect(() =>
      createSyntheticPack(rootDir, 'broken-pack', {
        catalog: {
          ruleset: {
            id: 'outro-ruleset',
            cobblemonVersion: '1.5.2+1.20.1',
            showdownVersion: '13',
            calcVersion: '0.11.0',
            sourceSha256: {},
          },
        },
      }),
    ).toThrow(/ruleset revisado/i);
  });

  it('usa o catálogo do perfil ativo no cálculo real e recusa espécie fora do subconjunto dele', () => {
    const rootDir = createTempDir('pack-calc-');
    const pack = createSyntheticPack(rootDir, 'sunlit-synth');
    const sha = 'b'.repeat(64);
    const snapshot = {
      schemaVersion: 2,
      capturedAt: '2026-01-01T00:00:00.000Z',
      worldName: 'synthetic',
      consistency: 'best-effort',
      sources: [{kind: 'party', sha256: sha, modifiedAt: '2026-01-01T00:00:00.000Z'}],
      individuals: [
        {
          uuid: 'u-blastoise',
          speciesId: 'cobblemon:blastoise',
          formId: 'normal',
          level: 40,
          location: {container: 'party', slot: 0},
          equippedMoves: [{id: 'cobblemon:watergun', pp: 25, ppUps: 0}],
          equippedMovesKnown: true,
          learnedMoves: [{id: 'cobblemon:surf', ppUps: 0}],
          learnedMovesKnown: true,
          observed: {nature: 'cobblemon:modest', ability: 'cobblemon:torrent', heldItem: null},
          battleStats: {ivs: facts(31), hyperTrainedIvs: facts(null), evs: facts(0)},
        },
      ],
    };
    const request = {
      sources: [{kind: 'party', sha256: sha}],
      individualUuid: 'u-blastoise',
      currentSlotIndex: 0,
      candidateMoveId: 'cobblemon:surf',
      target: {
        speciesId: 'cobblemon:charizard',
        formId: 'normal',
        level: 40,
        nature: 'cobblemon:hardy',
        ability: 'cobblemon:blaze',
        ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31},
        evs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0},
      },
      assumptions: {
        rulesetMatchesActiveWorld: true,
        actorBaselineConfirmed: true,
        actorFullHpConfirmed: true,
        targetBaselineConfirmed: true,
        fieldBaselineConfirmed: true,
      },
    };
    const calculated = calculateRealDamage(snapshot, request, {compatibility: pack.catalog});
    expect(calculated.ruleset.id).toBe('sunlit-synth-ruleset-v1');
    expect(calculated.ruleset.showdownVersion).toBe('13');
    expect(calculated.candidate.max).toBeGreaterThan(calculated.current.max);

    expect(() =>
      calculateRealDamage(
        snapshot,
        {
          ...request,
          target: {...request.target, speciesId: 'cobblemon:pikachu', ability: 'cobblemon:static'},
        },
        {compatibility: pack.catalog},
      ),
    ).toThrow(/subconjunto compatível/i);
  });

  it('adapta treinadores, progresso, guia e plano de capturas quando capabilities estão desligadas', async () => {
    const rootDir = createTempDir('pack-caps-');
    const pack = createSyntheticPack(rootDir, 'sunlit-synth');
    const guideData = pack.loadGuideData();
    const spawnData = pack.loadSpawnData();

    const trainers = listGuideTrainers(guideData);
    expect(trainers.map((t) => t.id)).toEqual(['rctmod:trainer_low', 'rctmod:boss_high']);

    const nextGoal = guideNextGoal(guideData, 28, {currentSeries: 'radicalred', victoryCounts: {}});
    expect(nextGoal.trainerId).toBe('rctmod:trainer_low');
    expect(nextGoal.basis).toBe('nível');
    expect(nextGoal.reason).not.toMatch(/radicalred/i);
    expect(guideNextGoal(guideData, 90, null).reason).not.toMatch(/radicalred/i);

    expect(deriveProgressLevelCap({}, {currentSeries: 'radicalred', victoryCounts: {}}, pack.meta)).toBeNull();
    const progress = readGuideProgressFromConfig({configPath: path.join(rootDir, 'inexistente.json'), pack});
    expect(progress.sources).toEqual([]);
    expect(progress.levelCap).toBeNull();
    expect(progress.pikaStar.kanto).toBeNull();

    const snapshot = {
      individuals: [
        {
          uuid: 'u-charizard',
          speciesId: 'cobblemon:charizard',
          formId: 'normal',
          level: 32,
          location: {container: 'party', slot: 0},
          equippedMoves: [{id: 'cobblemon:flamethrower', pp: 15, ppUps: 0}],
          equippedMovesKnown: true,
          learnedMoves: [],
          learnedMovesKnown: true,
          observed: {nature: 'cobblemon:hardy', ability: 'cobblemon:blaze', heldItem: null},
          battleStats: {ivs: facts(31), hyperTrainedIvs: facts(null), evs: facts(0)},
        },
      ],
    };

    const guide = await buildGuide({
      snapshot,
      goal: {kind: 'trainer', trainerId: 'rctmod:trainer_low'},
      data: guideData,
      levelCap: null,
    });
    expect(guide.team).toHaveLength(1);
    expect(guide.assumptions.some((text) => /level cap/i.test(text))).toBe(false);

    const capture = await buildCapturePlan({
      snapshot,
      data: {...guideData, spawns: spawnData},
      request: {
        goal: {kind: 'trainer', trainerId: 'rctmod:trainer_low'},
        levelCap: null,
        pikaStar: {},
      },
    });
    expect(capture.opponents.length).toBeGreaterThan(0);
    expect(Array.isArray(capture.growing)).toBe(true);
    expect(Array.isArray(capture.ready)).toBe(true);
  });

  it('config.example.json é um arquivo multi-perfil que o app aceita', () => {
    const listed = listConfiguredProfiles(path.resolve('config.example.json'));
    expect(listed.activeProfileId).toBe('all-the-mons');
    expect(listed.profiles.map((profile) => profile.packId)).toEqual(['all-the-mons', 'society-sunlit-cobblemon']);
  });

  it('lista e troca perfis em config.json sem expor caminhos locais nem UUIDs', () => {
    const dir = createTempDir('profiles-cfg-');
    const configPath = path.join(dir, 'config.json');
    const secretServerRoot = path.join(dir, 'secret-server-folder');
    const secretInstanceRoot = path.join(dir, 'secret-sunlit-instance');
    const uuid = '11111111-2222-3333-4444-555555555555';

    fs.writeFileSync(
      configPath,
      JSON.stringify({
        activeProfileId: 'atm',
        profiles: {
          atm: {label: 'All the Mons', packId: 'all-the-mons', serverRoot: secretServerRoot, playerUuid: uuid},
          sunlit: {
            label: 'Sunlit Singleplayer',
            packId: 'society-sunlit-cobblemon',
            instanceRoot: secretInstanceRoot,
            worldName: 'Mundo Secreto',
            playerUuid: uuid,
          },
        },
      }),
    );

    expect(readConfiguredPackId(configPath)).toBe('all-the-mons');
    expect(resolveActivePackId({configPath, dataSource: 'demo'})).toBe('all-the-mons');

    const listed = listConfiguredProfiles(configPath);
    expect(listed.activeProfileId).toBe('atm');
    expect(listed.profiles).toEqual([
      {id: 'atm', label: 'All the Mons', packId: 'all-the-mons', isActive: true, iconDataUrl: null},
      {id: 'sunlit', label: 'Sunlit Singleplayer', packId: 'society-sunlit-cobblemon', isActive: false, iconDataUrl: null},
    ]);
    const serialized = JSON.stringify(listed);
    expect(serialized).not.toContain('secret-server-folder');
    expect(serialized).not.toContain('secret-sunlit-instance');
    expect(serialized).not.toContain('Mundo Secreto');
    expect(serialized).not.toContain(uuid);

    const switched = selectConfiguredProfile(configPath, 'sunlit');
    expect(switched).toEqual({activeProfileId: 'sunlit', packId: 'society-sunlit-cobblemon'});
    expect(readConfiguredPackId(configPath)).toBe('society-sunlit-cobblemon');
    expect(() => selectConfiguredProfile(configPath, 'inexistente')).toThrow(/não existe/i);
  });
});
