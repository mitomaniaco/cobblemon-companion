import {describe, expect, it} from 'vitest';
import {typeGridTone} from '../src/features/individual/type-grid';

describe('typeGridTone', () => {
  it('Recebe: 2× e 4× vermelhos; ½×, ¼× e 0× verdes', () => {
    expect(typeGridTone('defense', 4)).toBe('bad');
    expect(typeGridTone('defense', 2)).toBe('bad');
    expect(typeGridTone('defense', 0.5)).toBe('good');
    expect(typeGridTone('defense', 0.25)).toBe('good');
    expect(typeGridTone('defense', 0)).toBe('good');
    expect(typeGridTone('defense', 1)).toBe('neutral');
  });

  it('Causa: 2× e 4× verdes; ½×, ¼× e 0× vermelhos', () => {
    expect(typeGridTone('attack', 4)).toBe('good');
    expect(typeGridTone('attack', 2)).toBe('good');
    expect(typeGridTone('attack', 0.5)).toBe('bad');
    expect(typeGridTone('attack', 0.25)).toBe('bad');
    expect(typeGridTone('attack', 0)).toBe('bad');
    expect(typeGridTone('attack', 1)).toBe('neutral');
  });
});
