import {describe, expect, it} from 'vitest';
import {hasVariablePower, movePowerLabel} from '../src/domain/move-power';

describe('hasVariablePower', () => {
  it('reconhece os golpes de poder variável pelo id do catálogo', () => {
    expect(hasVariablePower('cobblemon:low_kick')).toBe(true);
    expect(hasVariablePower('cobblemon:electro_ball')).toBe(true);
    expect(hasVariablePower('cobblemon:heavy_slam')).toBe(true);
    expect(hasVariablePower('cobblemon:grass_knot')).toBe(true);
  });

  it('golpe de poder fixo e id ausente ficam de fora', () => {
    expect(hasVariablePower('cobblemon:thunderbolt')).toBe(false);
    expect(hasVariablePower('cobblemon:seismic_toss')).toBe(false);
    expect(hasVariablePower(null)).toBe(false);
    expect(hasVariablePower('')).toBe(false);
  });
});

describe('movePowerLabel', () => {
  it('troca o número por "varia" e mantém o poder dos golpes fixos', () => {
    expect(movePowerLabel('cobblemon:low_kick', 0)).toBe('varia');
    expect(movePowerLabel('cobblemon:electro_ball', null)).toBe('varia');
    expect(movePowerLabel('cobblemon:thunderbolt', 90)).toBe(90);
    expect(movePowerLabel('cobblemon:thunderbolt', null)).toBeNull();
  });
});
