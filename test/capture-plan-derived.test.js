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
    expect(new Set(all.map((suggestion) => suggestion.replaces.uuid)).size).toBeGreaterThan(0);
    for (const suggestion of all) {
      expect(suggestion.fillsOpponentIds.every((id) => result.opponents.some((opponent) => opponent.id === id))).toBe(true);
      expect(suggestion.replaces.uuid.length).toBeGreaterThan(0);
      expect(suggestion.winsToday > suggestion.replaces.winsToday || suggestion.winsHorizon > suggestion.replaces.winsHorizon).toBe(true);
    }
    expect(Date.now() - started).toBeLessThan(60_000);
  }, 120_000);
});
