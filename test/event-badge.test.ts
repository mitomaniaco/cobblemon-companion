import {describe, expect, it} from 'vitest';
import {eventLabel} from '../src/features/guide/EventBadge';

describe('eventLabel', () => {
  it.each([
    [{kind: 'level', level: 36, missing: 12} as const, 'Evolui no Nv. 36, faltam 12'],
    [{kind: 'level', level: 36, missing: 0} as const, 'Evolui no Nv. 36'],
    [{kind: 'item', itemId: 'cobblemon:leaf_stone'} as const, 'Evolui com Leaf Stone'],
    [{kind: 'condition', text: 'Amizade alta' } as const, 'Amizade alta'],
    [{kind: 'swap', name: 'Heracross'} as const, 'Troque pelo Heracross do PC'],
    [{kind: 'capture', name: 'Starly'} as const, 'Capture o Starly'],
    [{kind: 'keep'} as const, 'Mantém como está'],
  ])('%o → %s', (event, label) => {
    expect(eventLabel(event)).toBe(label);
  });
});
