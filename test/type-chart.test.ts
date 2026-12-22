import {describe, expect, it} from 'vitest';
import {attackMultipliers, defensiveMultipliers, typeEffectiveness} from '../src/domain/type-chart';

describe('tabela de tipos', () => {
  it('usa a tabela do jogo', () => {
    expect(typeEffectiveness('Fire', 'Grass')).toBe(2);
    expect(typeEffectiveness('Electric', 'Ground')).toBe(0);
    expect(typeEffectiveness('Ghost', 'Normal')).toBe(0);
    expect(typeEffectiveness('Fairy', 'Dragon')).toBe(2);
    expect(typeEffectiveness('Water', 'Fire')).toBe(2);
  });

  it('defesa de tipo duplo multiplica e imunidade zera', () => {
    expect(defensiveMultipliers(['Grass', 'Poison']).Fire).toBe(2);
    expect(defensiveMultipliers(['Grass', 'Poison']).Water).toBe(0.5);
    expect(defensiveMultipliers(['Flying', 'Ground']).Electric).toBe(0);
    expect(defensiveMultipliers(['Steel', 'Fairy']).Ground).toBe(2);
  });

  it('ataque usa o melhor golpe com poder e ignora golpe sem poder', () => {
    const moves = [
      {type: 'Water', power: 60},
      {type: 'Ice', power: 90},
      {type: 'Normal', power: null},
    ];
    const multipliers = attackMultipliers(moves);
    expect(multipliers.Dragon).toBe(2);
    expect(multipliers.Water).toBe(0.5);
    expect(multipliers.Fighting).toBe(1);
    expect(attackMultipliers([{type: 'Fire', power: null}]).Grass).toBe(1);
  });
});
