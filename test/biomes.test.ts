import {describe, expect, it} from 'vitest';
import {biomeInfo} from '../src/ui/biomes';

describe('biomeInfo', () => {
  it.each([
    ['#cobblemon:is_ocean', 'Oceano', 'Waves'],
    ['cobblemon:is_ocean', 'Oceano', 'Waves'],
    ['#cobblemon:nether/is_mountain', 'Nether', 'Mountains'],
    ['#cobblemon:floral_meadow', 'Campo florido', 'Flower'],
    ['is_forest', 'Florestas', 'Tree'],
  ])('resolve %s', (id, label, icon) => {
    expect(biomeInfo(id)).toMatchObject({label, icon});
  });

  it('tag desconhecida fica sem rótulo e usa o ícone de planta', () => {
    expect(biomeInfo('#cobblemon:is_unknown_place')).toEqual({label: null, short: null, icon: 'Plant', color: '#8fc466'});
  });

  it('todo bioma conhecido tem rótulo, sigla e cor', () => {
    for (const id of ['is_ocean', 'is_sky', 'is_badlands', 'is_dripstone', 'is_overworld']) {
      const info = biomeInfo(id);
      expect(info.label).not.toBeNull();
      expect(info.short).not.toBeNull();
      expect(info.color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
