import {describe, expect, it} from 'vitest';
import {EV_SHORTCUTS} from '../src/features/guide/ev-shortcuts';

const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;

describe('atalhos de treino', () => {
  it('cobre os seis atributos, com item e vitamina de Cobblemon', () => {
    expect(Object.keys(EV_SHORTCUTS).sort()).toEqual([...STATS].sort());
    for (const stat of STATS) {
      expect(EV_SHORTCUTS[stat].heldItemId).toMatch(/^cobblemon:power_/);
      expect(EV_SHORTCUTS[stat].vitaminId).toMatch(/^cobblemon:/);
    }
    expect(EV_SHORTCUTS.spa).toEqual({heldItemId: 'cobblemon:power_lens', vitaminId: 'cobblemon:calcium'});
    expect(EV_SHORTCUTS.hp).toEqual({heldItemId: 'cobblemon:power_weight', vitaminId: 'cobblemon:hp_up'});
  });

  it('cada atributo tem uma combinação única', () => {
    const ids = Object.values(EV_SHORTCUTS).flatMap((entry) => [entry.heldItemId, entry.vitaminId]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
