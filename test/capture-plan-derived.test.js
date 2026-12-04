import {createRequire} from 'node:module';
import {describe, expect, it} from 'vitest';

const require = createRequire(import.meta.url);
const {getPack} = require('../electron/lib/pack-registry.cjs');
const {loadDemoSnapshot} = require('../electron/lib/demo-source.cjs');
const {buildCapturePlan} = require('../electron/lib/guide/capture-plan.cjs');

describe('capturas ao alcance da party', () => {
  it('separa quem cresce de quem já chega pronto, sem repetir linha ou tipo e com substituição válida', async () => {
    const pack = getPack('all-the-mons');
    const data = {...pack.loadGuideData(), spawns: pack.loadSpawnData()};
    const snapshot = loadDemoSnapshot();
    const started = Date.now();
    const result = await buildCapturePlan({
      snapshot,
      data,
      request: {sources: [], goal: {kind: 'pve'}, levelCap: null, pikaStar: {}},
    });
    console.log(`CAPTURE_PLAN_MS ${Date.now() - started}`);
    expect(result.opponents).toHaveLength(30);
    expect(result.growing.length).toBeLessThanOrEqual(4);
    expect(result.ready.length).toBeLessThanOrEqual(4);
    expect(result.growing.every((suggestion) => suggestion.stages.length > 0)).toBe(true);
    expect(result.ready.every((suggestion) => suggestion.stages.length === 0)).toBe(true);
    const all = [...result.growing, ...result.ready];
    expect(all.every((suggestion) => suggestion.catchable !== 'bloqueada')).toBe(true);
    expect(all.every((suggestion) => suggestion.levelMin <= result.referenceLevel + 10)).toBe(true);
    expect(all.every((suggestion) => suggestion.winsHorizon >= 0)).toBe(true);
    expect(all.length).toBeGreaterThan(0);
    // Evoluções e pré-evoluções de quem o jogador já tem não são captura: Raichu com Pikachu, Wartortle com Squirtle.
    const relatives = ['raichu', 'pichu', 'wartortle', 'arcanine', 'gloom', 'machoke', 'haunter'];
    expect(all.filter((suggestion) => relatives.includes(suggestion.speciesId.replace('cobblemon:', '')))).toEqual([]);
    for (const suggestion of all) {
      expect(suggestion.fillsOpponentIds.every((id) => result.opponents.some((opponent) => opponent.id === id))).toBe(true);
      expect(suggestion.replaces.uuid.length).toBeGreaterThan(0);
      expect(suggestion.winsToday > suggestion.replaces.winsToday || suggestion.winsHorizon > suggestion.replaces.winsHorizon).toBe(true);
    }
    expect(Date.now() - started).toBeLessThan(60_000);

    // Com vaga na party ninguém sai: a captura só precisa melhorar a equipe.
    const last = snapshot.individuals.findLast((individual) => individual.location.container === 'party');
    const vacant = await buildCapturePlan({
      snapshot: {...snapshot, individuals: snapshot.individuals.filter((individual) => individual !== last)},
      data,
      request: {sources: [], goal: {kind: 'pve'}, levelCap: null, pikaStar: {}},
    });
    const additions = [...vacant.growing, ...vacant.ready];
    expect(additions.length).toBeGreaterThan(0);
    expect(additions.every((suggestion) => suggestion.replaces === null)).toBe(true);
  }, 120_000);
});
