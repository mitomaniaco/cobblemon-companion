import {describe, expect, it} from 'vitest';
import {typeMultiplierView} from '../src/ui/TypeMultiplier';

describe('typeMultiplierView', () => {
  it.each([
    [4, '4×', 'good'],
    [2, '2×', 'good'],
    [0.5, '½×', 'bad'],
    [0.25, '¼×', 'bad'],
    [0, '0×', 'none'],
  ] as const)('%s mostra %s', (value, text, tone) => {
    expect(typeMultiplierView(value)).toMatchObject({text, tone});
  });

  it('1× não aparece', () => {
    expect(typeMultiplierView(1)).toBeNull();
  });

  it('cada valor tem nome acessível em português', () => {
    expect(typeMultiplierView(2)?.label).toBe('super eficaz, 2 vezes');
    expect(typeMultiplierView(0.5)?.label).toBe('pouco eficaz, metade do dano');
    expect(typeMultiplierView(0)?.label).toBe('sem efeito');
  });
});
