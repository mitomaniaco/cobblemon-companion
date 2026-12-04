import fs from 'node:fs';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {strToU8, zipSync} from 'fflate';
import {afterEach, describe, expect, it} from 'vitest';
import {deriveAdvancements, deriveTrainer} from '../scripts/lib/guide-data.mjs';
import {discoverOpenLoaderDataZips, findCobblemonJar, readShowdownZip} from '../scripts/lib/pack-sources.mjs';

const require = createRequire(import.meta.url);
const {buildPackContext, getPack} = require('../electron/lib/pack-registry.cjs');
const {buildGuide} = require('../electron/lib/guide/engine.cjs');
const {buildBattlePlan} = require('../electron/lib/guide/battle-plan.cjs');
const {buildCapturePlan} = require('../electron/lib/guide/capture-plan.cjs');
const {listGuideTrainers, guideNextGoal} = require('../electron/lib/guide/trainers.cjs');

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

describe('geradores genéricos (Forge 1.20.1, OpenLoader ZIPs e RCT 0.12.1)', () => {
  it('detecta JAR do Cobblemon via META-INF/mods.toml e showdown.zip em assets/cobblemon/', () => {
    const dir = createTempDir('pack-sources-');
    const modsDir = path.join(dir, 'mods');
    fs.mkdirSync(modsDir, {recursive: true});

    const otherJar = zipSync({'META-INF/mods.toml': strToU8('[[mods]]\nmodId="jei"\n')});
    const fakeShowdown = zipSync({'data/moves.js': strToU8('var Moves = {};')});
    const cobJar = zipSync({
      'META-INF/mods.toml': strToU8('[[mods]]\nmodId="cobblemon"\nversion="1.5.2+1.20.1"\n'),
      'assets/cobblemon/showdown.zip': fakeShowdown,
    });
    fs.writeFileSync(path.join(modsDir, 'jei-forge.jar'), otherJar);
    fs.writeFileSync(path.join(modsDir, 'Sunlit_Cobblebackported-forge-1.5.2.jar'), cobJar);

    const jars = fs.readdirSync(modsDir);
    const found = findCobblemonJar(modsDir, jars);
    expect(found).toBe('Sunlit_Cobblebackported-forge-1.5.2.jar');

    const showdown = readShowdownZip(path.join(modsDir, found));
    expect(showdown.entryPath).toBe('assets/cobblemon/showdown.zip');
    expect(showdown.bytes.length).toBeGreaterThan(0);
  });

  it('descobre datapacks .zip configurados em OpenLoader additionalFolders ignorando ZIPs sem data/', () => {
    const dir = createTempDir('openloader-');
    fs.mkdirSync(path.join(dir, 'config', 'openloader'), {recursive: true});
    fs.mkdirSync(path.join(dir, 'resourcepacks'), {recursive: true});
    fs.writeFileSync(
      path.join(dir, 'config', 'openloader', 'advanced_options.json'),
      JSON.stringify({dataPacks: {enabled: true, additionalFolders: ['resourcepacks']}}),
    );

    fs.writeFileSync(
      path.join(dir, 'resourcepacks', 'with-data.zip'),
      zipSync({'data/cobblemon/species/generation1/pikachu.json': strToU8('{}')}),
    );
    fs.writeFileSync(
      path.join(dir, 'resourcepacks', 'textures-only.zip'),
      zipSync({'assets/rctmod/textures/trainers/default.png': strToU8('png')}),
    );

    const discovered = discoverOpenLoaderDataZips(dir);
    expect(discovered.map((entry) => entry.label)).toEqual(['resourcepacks/with-data.zip']);
    expect(discovered[0].sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('normaliza treinadores do RCT 0.12.1 (displayName, battleType, minecraft:air, IVs/EVs longos e aspectos cosméticos)', () => {
    const trainer = deriveTrainer(
      {
        displayName: 'Ace Swimmer Test',
        battleType: 'doubles',
        team: [
          {
            species: 'cobblemon:farigiraf',
            level: 65,
            ability: 'armortail',
            nature: 'cobblemon:bold',
            moveset: ['psychic', 'protect'],
            heldItem: 'minecraft:air',
            ivs: {hp: 31, attack: 0, defence: 31, special_attack: 31, special_defence: 31, speed: 0},
            evs: {hp: 252, defense: 128, special_defense: 128},
            aspects: ['female', 'shiny'],
          },
          {
            species: 'cobblemon:arcanine',
            level: 66,
            ability: 'intimidate',
            nature: 'adamant',
            moveset: ['flareblitz'],
            heldItem: ['minecraft:air', 'cobblemon:none', 'cobblemon:choice_band'],
            aspects: ['hisui', 'male'],
          },
          {
            species: 'cobblemon:basculegion',
            level: 67,
            ability: 'adaptability',
            nature: 'modest',
            moveset: ['surf'],
            aspects: ['female'],
          },
        ],
      },
      {
        id: 'rctmod:ace_swimmer_test',
        jar: 'kubejs/data',
        sha256: 'a'.repeat(64),
        file: 'data/rctmod/trainers/ace_swimmer_test.json',
        mob: null,
        species: {
          farigiraf: {forms: []},
          arcanine: {forms: [{name: 'Hisui', aspects: ['hisuian']}]},
          basculegion: {forms: [{name: 'F', aspects: ['female']}]},
        },
      },
    );

    expect(trainer.name).toBe('Ace Swimmer Test');
    expect(trainer.format).toBe('doubles');
    expect(trainer.team[0].heldItem).toBeNull();
    expect(trainer.team[0].ivs).toEqual({hp: 31, atk: 0, def: 31, spa: 31, spd: 31, spe: 0});
    expect(trainer.team[0].evs).toEqual({hp: 252, def: 128, spd: 128});
    expect(trainer.team[0].aspects).toEqual([]);
    expect(trainer.team[1].heldItem).toEqual(['cobblemon:choice_band']);
    expect(trainer.team[1].aspects).toEqual(['hisuian']);
    expect(trainer.team[2].aspects).toEqual(['female']);
  });

  it('suporta trainer_id singular (RCT 0.12.1) além de trainer_ids plural em deriveAdvancements', () => {
    const result = deriveAdvancements([
      {
        namespace: 'rctmod',
        name: 'defeat_leader',
        json: {criteria: {defeat: {trigger: 'rctmod:defeat_count', conditions: {trainer_id: 'leader_test', count: 1}}}},
      },
    ]);
    expect(result).toEqual({'rctmod:trainers/defeat_leader': ['rctmod:leader_test']});
  });
});

describe('dados versionados do perfil society-sunlit-cobblemon', () => {
  const pack = getPack('society-sunlit-cobblemon');
  const guideData = pack.loadGuideData();
  const spawnData = pack.loadSpawnData();
  const context = buildPackContext('society-sunlit-cobblemon');

  it('carrega metadados, catálogo compatível e capacidades corretas', () => {
    expect(pack.meta.loader).toBe('forge');
    expect(pack.meta.minecraftVersion).toBe('1.20.1');
    expect(pack.meta.cobblemonVersion).toBe('1.5.2+1.20.1');
    expect(pack.meta.showdownVersion).toBe('13');
    expect(pack.meta.primarySeries).toBeNull();
    expect(pack.meta.capabilities).toEqual({campaign: false, levelCap: false, pikaStar: false, catchLevelRule: false});
    expect(Object.keys(pack.catalog.species).length).toBeGreaterThan(950);
    expect(Object.keys(pack.catalog.moves).length).toBeGreaterThan(950);
    expect(Object.keys(context.texts.moves).length).toBeGreaterThan(500);
  });

  it('treinadores versionados têm nomes válidos, formatos corretos, sem minecraft:air e IVs/EVs canônicos', () => {
    expect(guideData.trainers.length).toBe(955);
    const validStats = new Set(STATS);
    for (const trainer of guideData.trainers) {
      expect(trainer.name.trim().length, trainer.id).toBeGreaterThan(0);
      expect(['singles', 'doubles'], trainer.id).toContain(trainer.format);
      for (const pokemon of trainer.team) {
        expect(pokemon.level >= 1 && pokemon.level <= 100, trainer.id).toBe(true);
        if (pokemon.heldItem !== null) {
          expect(pokemon.heldItem.includes('minecraft:air'), trainer.id).toBe(false);
          expect(pokemon.heldItem.includes('cobblemon:none'), trainer.id).toBe(false);
          expect(pokemon.heldItem.includes('none'), trainer.id).toBe(false);
        }
        for (const key of Object.keys(pokemon.ivs ?? {})) expect(validStats.has(key), `${trainer.id} iv ${key}`).toBe(true);
        for (const key of Object.keys(pokemon.evs ?? {})) expect(validStats.has(key), `${trainer.id} ev ${key}`).toBe(true);
        expect(pokemon.aspects.includes('male'), trainer.id).toBe(false);
        expect(pokemon.aspects.includes('genderless'), trainer.id).toBe(false);
        expect(pokemon.aspects.includes('shiny'), trainer.id).toBe(false);
      }
    }
    const eonBear = guideData.trainers.find((trainer) => trainer.id === 'rctmod:eon_soul_bear');
    expect(eonBear?.format).toBe('doubles');
    expect(eonBear?.name).toBe('Eon Soul Bear');
  });

  it('spawns versionados têm biomas resolvidos e regras livres (outOfBattle/pikaStar nulos)', () => {
    expect(Object.keys(spawnData.pools.species).length).toBeGreaterThan(800);
    expect(spawnData.rules.outOfBattle).toBeNull();
    expect(spawnData.rules.pikaStar).toBeNull();
    expect(Object.keys(spawnData.biomes.tags).length).toBeGreaterThan(50);
  });

  it('EV por espécie e efeitos dos golpes chegam nos dados do perfil', () => {
    expect(guideData.evYields).not.toBeNull();
    expect(Object.keys(guideData.evYields).sort()).toEqual(Object.keys(guideData.learnsets).sort());
    for (const [slug, yieldByStat] of Object.entries(guideData.evYields)) {
      for (const [stat, value] of Object.entries(yieldByStat)) {
        expect(STATS).toContain(stat);
        expect(value > 0, `${slug} ${stat}`).toBe(true);
      }
    }
    expect(guideData.evYields.abra).toMatchObject({spa: 1});
    expect(context.texts.moves.ember?.effects).toEqual([{chance: 10, status: 'brn'}]);
    expect(context.texts.moves.growl?.effects).toEqual([{chance: 100, boosts: {atk: -1}}]);
    expect(context.texts.moves.agility?.effects).toEqual([{chance: 100, selfBoosts: {spe: 2}}]);
  });

  it('executa lista de treinadores, próximo objetivo, guia, plano de batalha e capturas no perfil Sunlit', async () => {
    const trainers = listGuideTrainers(guideData);
    expect(trainers.length).toBe(955);
    expect(trainers[0].maxLevel).toBeLessThanOrEqual(trainers.at(-1).maxLevel);

    const nextGoal = guideNextGoal(guideData, 45, null);
    expect(nextGoal.trainerId).not.toBeNull();
    expect(nextGoal.reason).not.toMatch(/radicalred/i);

    const snapshot = {
      individuals: [
        {
          uuid: 'u-sunlit-1',
          speciesId: 'cobblemon:garchomp',
          formId: 'normal',
          level: 95,
          location: {container: 'party', slot: 0},
          equippedMoves: [
            {id: 'cobblemon:earthquake', pp: 10, ppUps: 0},
            {id: 'cobblemon:dragonclaw', pp: 15, ppUps: 0},
            {id: 'cobblemon:stoneedge', pp: 5, ppUps: 0},
            {id: 'cobblemon:crunch', pp: 15, ppUps: 0},
          ],
          equippedMovesKnown: true,
          learnedMoves: [],
          learnedMovesKnown: true,
          observed: {nature: 'cobblemon:jolly', ability: 'cobblemon:roughskin', heldItem: null},
          battleStats: {ivs: facts(31), hyperTrainedIvs: facts(null), evs: facts(0)},
        },
      ],
    };

    const guide = await buildGuide({
      snapshot,
      goal: {kind: 'trainer', trainerId: 'rctmod:ace_swimmer_jameson'},
      data: guideData,
      levelCap: null,
    });
    expect(guide.team).toHaveLength(1);
    expect(guide.opponents.length).toBeGreaterThan(0);
    expect(guide.assumptions.some((text) => /level cap/i.test(text))).toBe(false);

    const battle = await buildBattlePlan({
      snapshot,
      data: guideData,
      request: {
        sources: [],
        trainerId: 'rctmod:ace_swimmer_jameson',
        team: [
          {
            uuid: 'u-sunlit-1',
            moveIds: guide.team[0].moves.filter((m) => m.evaluated).map((m) => m.id),
            itemId: guide.team[0].item.status === 'nenhum' ? null : guide.team[0].item.id,
          },
        ],
        levelCap: null,
      },
    });
    expect(battle.status).toBe('plano');
    expect(battle.entries.length).toBeGreaterThan(0);

    const capture = await buildCapturePlan({
      snapshot,
      data: {...guideData, spawns: spawnData},
      request: {
        goal: {kind: 'trainer', trainerId: 'rctmod:ace_swimmer_jameson'},
        levelCap: null,
        pikaStar: {},
      },
    });
    expect(capture.opponents.length).toBeGreaterThan(0);
    for (const suggestion of [...capture.growing, ...capture.ready]) {
      expect(suggestion.catchable).not.toBe('bloqueada');
      // A party desta fixture tem vaga: ninguém precisa sair.
      expect(suggestion.replaces).toBeNull();
    }
  }, 30_000);
});
