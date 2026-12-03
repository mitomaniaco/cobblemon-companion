import {describe, expect, it} from 'vitest';
import {strengthTone} from '../src/ui/StrengthRing';

describe('strengthTone', () => {
  it.each([
    [20, 30, 'good'],
    [19, 30, 'mid'],
    [10, 30, 'mid'],
    [9, 30, 'bad'],
  ])('%i de %i → %s', (wins, total, tone) => {
    expect(strengthTone(wins, total)).toBe(tone);
  });

  it('sem adversários o anel fica vazio e vermelho, nunca "bom"', () => {
    expect(strengthTone(0, 0)).toBe('bad');
  });
});
