import {createRequire} from 'node:module';
import {describe, expect, it} from 'vitest';

const require = createRequire(import.meta.url);
const {cobblemonItemId, heldItemCatalogKey, heldItemCatalogName} = require('../electron/lib/item-id.cjs');
const {getPack} = require('../electron/lib/pack-registry.cjs');
const {calculateRealDamage} = require('../electron/lib/real-damage.cjs');

const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const knownFacts = (value) =>
  Object.fromEntries(STATS.map((stat) => [stat, {state: 'known', value, provenance: {sourceKind: 'party', nbtPath: stat}}]));

describe('alias bidirecional de itens entre Cobblemon e Showdown (item-id.cjs)', () => {
  const atmCatalog = getPack('all-the-mons').catalog;
  const sunlitCatalog = getPack('society-sunlit-cobblemon').catalog;

  it('resolve charcoal_stick e charcoal em ambos os catálogos (1.7 e 1.5)', () => {
    expect(heldItemCatalogKey('cobblemon:charcoal_stick', atmCatalog)).toBe('charcoal');
    expect(heldItemCatalogKey('cobblemon:charcoal', atmCatalog)).toBe('charcoal');
    expect(heldItemCatalogName('cobblemon:charcoal_stick', atmCatalog)).toBe('Charcoal');
    expect(heldItemCatalogName('cobblemon:charcoal', atmCatalog)).toBe('Charcoal');

    expect(heldItemCatalogKey('cobblemon:charcoal_stick', sunlitCatalog)).toBe('charcoal');
    expect(heldItemCatalogKey('cobblemon:charcoal', sunlitCatalog)).toBe('charcoal');
    expect(heldItemCatalogName('cobblemon:charcoal_stick', sunlitCatalog)).toBe('Charcoal');
    expect(heldItemCatalogName('cobblemon:charcoal', sunlitCatalog)).toBe('Charcoal');

    expect(cobblemonItemId('charcoal', 'Charcoal')).toBe('cobblemon:charcoal_stick');
    expect(cobblemonItemId('choiceband', 'Choice Band')).toBe('cobblemon:choice_band');
  });

  it('retorna null para item desconhecido, sem namespace ou vazio', () => {
    expect(heldItemCatalogKey(null, atmCatalog)).toBeNull();
    expect(heldItemCatalogKey('charcoal', atmCatalog)).toBeNull();
    expect(heldItemCatalogKey('cobblemon:item_inexistente', atmCatalog)).toBeNull();
    expect(heldItemCatalogName('cobblemon:item_inexistente', sunlitCatalog)).toBeNull();
  });

  it('aplica Charcoal no cálculo real do Sunlit e do All the Mons tanto com charcoal quanto charcoal_stick', () => {
    const makeSnapshot = (heldItem) => ({
      schemaVersion: 2,
      capturedAt: '2026-01-01T00:00:00.000Z',
      worldName: 'test-world',
      consistency: 'best-effort',
      sources: [{kind: 'party', modifiedAt: '2026-01-01T00:00:00.000Z', sha256: 'a'.repeat(64)}],
      warnings: [],
      individuals: [
        {
          uuid: 'u-charcoal',
          speciesId: 'cobblemon:charizard',
          formId: 'normal',
          level: 50,
          location: {container: 'party', slot: 0},
          equippedMoves: [
            {id: 'cobblemon:flamethrower', pp: 15, ppUps: 0},
            {id: 'cobblemon:airslash', pp: 15, ppUps: 0},
          ],
          equippedMovesKnown: true,
          learnedMoves: [{id: 'cobblemon:fireblast', ppUps: 0}],
          learnedMovesKnown: true,
          observed: {nature: 'cobblemon:modest', ability: 'cobblemon:blaze', heldItem},
          battleStats: {ivs: knownFacts(31), hyperTrainedIvs: knownFacts(null), evs: knownFacts(0)},
        },
      ],
    });
    const baseRequest = {
      sources: [{kind: 'party', sha256: 'a'.repeat(64)}],
      individualUuid: 'u-charcoal',
      currentSlotIndex: 0,
      candidateMoveId: 'cobblemon:fireblast',
      target: {
        speciesId: 'cobblemon:venusaur',
        formId: 'normal',
        level: 50,
        nature: 'cobblemon:modest',
        ability: 'cobblemon:overgrow',
        ivs: Object.fromEntries(STATS.map((s) => [s, 31])),
        evs: Object.fromEntries(STATS.map((s) => [s, 0])),
      },
      assumptions: {
        rulesetMatchesActiveWorld: true,
        actorBaselineConfirmed: true,
        actorFullHpConfirmed: true,
        targetBaselineConfirmed: true,
        fieldBaselineConfirmed: true,
      },
    };

    const sunlitWithStick = calculateRealDamage(makeSnapshot('cobblemon:charcoal_stick'), baseRequest, {
      catalog: sunlitCatalog,
    });
    const sunlitWithCharcoal = calculateRealDamage(makeSnapshot('cobblemon:charcoal'), baseRequest, {
      catalog: sunlitCatalog,
    });
    const sunlitWithoutItem = calculateRealDamage(makeSnapshot(null), baseRequest, {
      catalog: sunlitCatalog,
    });
    expect(sunlitWithStick.actor.heldItem).toBe('Charcoal');
    expect(sunlitWithCharcoal.actor.heldItem).toBe('Charcoal');
    expect(sunlitWithStick.current.min).toBe(sunlitWithCharcoal.current.min);
    expect(sunlitWithStick.current.max).toBe(sunlitWithCharcoal.current.max);
    expect(sunlitWithCharcoal.current.min).toBeGreaterThan(sunlitWithoutItem.current.min);

    const atmWithCharcoal = calculateRealDamage(makeSnapshot('cobblemon:charcoal'), baseRequest, {
      catalog: atmCatalog,
    });
    expect(atmWithCharcoal.actor.heldItem).toBe('Charcoal');
    expect(atmWithCharcoal.current.min).toBe(sunlitWithCharcoal.current.min);
  });
});
