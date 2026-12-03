import type {PokemonType} from './dex';

/** Tabela de tipos do jogo (atacante → defensor), como no Showdown. */
const CHART: Record<string, Partial<Record<string, number>>> = {
  Normal: {Rock: 0.5, Ghost: 0, Steel: 0.5},
  Fire: {Fire: 0.5, Water: 0.5, Grass: 2, Ice: 2, Bug: 2, Rock: 0.5, Dragon: 0.5, Steel: 2},
  Water: {Fire: 2, Water: 0.5, Grass: 0.5, Ground: 2, Rock: 2, Dragon: 0.5},
  Electric: {Water: 2, Electric: 0.5, Grass: 0.5, Ground: 0, Flying: 2, Dragon: 0.5},
  Grass: {Fire: 0.5, Water: 2, Grass: 0.5, Poison: 0.5, Ground: 2, Flying: 0.5, Bug: 0.5, Rock: 2, Dragon: 0.5, Steel: 0.5},
  Ice: {Fire: 0.5, Water: 0.5, Grass: 2, Ice: 0.5, Ground: 2, Flying: 2, Dragon: 2, Steel: 0.5},
  Fighting: {Normal: 2, Ice: 2, Poison: 0.5, Flying: 0.5, Psychic: 0.5, Bug: 0.5, Rock: 2, Ghost: 0, Dark: 2, Steel: 2, Fairy: 0.5},
  Poison: {Grass: 2, Poison: 0.5, Ground: 0.5, Rock: 0.5, Ghost: 0.5, Steel: 0, Fairy: 2},
  Ground: {Fire: 2, Electric: 2, Grass: 0.5, Poison: 2, Flying: 0, Bug: 0.5, Rock: 2, Steel: 2},
  Flying: {Electric: 0.5, Grass: 2, Fighting: 2, Bug: 2, Rock: 0.5, Steel: 0.5},
  Psychic: {Fighting: 2, Poison: 2, Psychic: 0.5, Dark: 0, Steel: 0.5},
  Bug: {Fire: 0.5, Grass: 2, Fighting: 0.5, Poison: 0.5, Flying: 0.5, Psychic: 2, Ghost: 0.5, Dark: 2, Steel: 0.5, Fairy: 0.5},
  Rock: {Fire: 2, Ice: 2, Fighting: 0.5, Ground: 0.5, Flying: 2, Bug: 2, Steel: 0.5},
  Ghost: {Normal: 0, Psychic: 2, Ghost: 2, Dark: 0.5},
  Dragon: {Dragon: 2, Steel: 0.5, Fairy: 0},
  Dark: {Fighting: 0.5, Psychic: 2, Ghost: 2, Dark: 0.5, Fairy: 0.5},
  Steel: {Fire: 0.5, Water: 0.5, Electric: 0.5, Ice: 2, Rock: 2, Steel: 0.5, Fairy: 2},
  Fairy: {Fire: 0.5, Fighting: 2, Poison: 0.5, Dragon: 2, Dark: 2, Steel: 0.5},
};

export const ALL_TYPES: PokemonType[] = [
  'Normal',
  'Fire',
  'Water',
  'Electric',
  'Grass',
  'Ice',
  'Fighting',
  'Poison',
  'Ground',
  'Flying',
  'Psychic',
  'Bug',
  'Rock',
  'Ghost',
  'Dragon',
  'Dark',
  'Steel',
  'Fairy',
];

export const typeEffectiveness = (attack: string, defend: string): number => CHART[attack]?.[defend] ?? 1;

/** Multiplicador que o Pokémon sofre de cada tipo de ataque (produto dos tipos dele). */
export function defensiveMultipliers(types: readonly string[]): Record<PokemonType, number> {
  return Object.fromEntries(
    ALL_TYPES.map((attack) => [attack, types.reduce((value, defend) => value * typeEffectiveness(attack, defend), 1)]),
  ) as Record<PokemonType, number>;
}

/** Melhor multiplicador entre os golpes (só os que têm poder entram); 1× quando nenhum golpe cobre. */
export function attackMultipliers(moveTypes: ReadonlyArray<{type: string | null; power: number | null}>): Record<PokemonType, number> {
  const usable = moveTypes.flatMap((move) => (move.type !== null && move.power !== null && move.power > 0 ? [move.type] : []));
  return Object.fromEntries(
    ALL_TYPES.map((defend) => [defend, usable.length === 0 ? 1 : Math.max(...usable.map((attack) => typeEffectiveness(attack, defend)))]),
  ) as Record<PokemonType, number>;
}
