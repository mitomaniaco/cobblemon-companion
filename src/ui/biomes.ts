/**
 * Biomas do Cobblemon: id de tag → ícone, cor e rótulo curto. A cor é a única exceção ao token
 * (tabela fixa do jogo); o resto da tela continua usando os tokens de `tokens.css`.
 */

export type BiomeIconName =
  | 'Cactus'
  | 'Cloud'
  | 'Diamond'
  | 'Drop'
  | 'Flower'
  | 'GlobeHemisphereWest'
  | 'Grains'
  | 'Island'
  | 'Mountains'
  | 'Plant'
  | 'Tree'
  | 'TreeEvergreen'
  | 'TreePalm'
  | 'Waves';

type BiomeInfo = {
  /** `null` quando a tag não está na tabela: quem usa mostra o texto que veio do motor. */
  label: string | null;
  short: string | null;
  icon: BiomeIconName;
  color: string;
};

const FALLBACK: BiomeInfo = {label: null, short: null, icon: 'Plant', color: '#8fc466'};

const BIOMES: Record<string, BiomeInfo> = {
  is_island: {label: 'Ilhas', short: 'Ilhas', icon: 'Island', color: '#58c2c0'},
  is_ocean: {label: 'Oceano', short: 'Oceano', icon: 'Waves', color: '#3f74d6'},
  is_sky: {label: 'Céu', short: 'Céu', icon: 'Cloud', color: '#9fc7ee'},
  is_badlands: {label: 'Badlands', short: 'Badlands', icon: 'Mountains', color: '#d98245'},
  is_savanna: {label: 'Savana', short: 'Savana', icon: 'Tree', color: '#d3ab4c'},
  is_jungle: {label: 'Selva', short: 'Selva', icon: 'TreePalm', color: '#3fa66a'},
  is_mountain: {label: 'Montanhas', short: 'Mont.', icon: 'Mountains', color: '#97a3bd'},
  is_freshwater: {label: 'Rios e lagos', short: 'Rios', icon: 'Waves', color: '#58a6e8'},
  is_peak: {label: 'Picos', short: 'Picos', icon: 'Mountains', color: '#97a3bd'},
  is_highlands: {label: 'Terras altas', short: 'Altas', icon: 'Mountains', color: '#6fa7a0'},
  is_plains: {label: 'Planícies', short: 'Plan.', icon: 'Grains', color: '#a9c65a'},
  is_bamboo: {label: 'Floresta de bambu', short: 'Bambu', icon: 'Plant', color: '#9ccc4f'},
  is_hills: {label: 'Colinas', short: 'Colinas', icon: 'Mountains', color: '#79b06a'},
  is_snowy_forest: {label: 'Floresta nevada', short: 'Neve', icon: 'TreeEvergreen', color: '#bfe0ec'},
  is_desert: {label: 'Deserto', short: 'Deserto', icon: 'Cactus', color: '#e0c06a'},
  is_forest: {label: 'Florestas', short: 'Floresta', icon: 'Tree', color: '#5fae58'},
  is_swamp: {label: 'Pântano', short: 'Pântano', icon: 'Drop', color: '#7d9a5a'},
  is_grassland: {label: 'Campos', short: 'Campos', icon: 'Plant', color: '#8fc466'},
  is_sandy: {label: 'Areia', short: 'Areia', icon: 'Cactus', color: '#e0c06a'},
  is_dripstone: {label: 'Cavernas de espeleotema', short: 'Cavernas', icon: 'Diamond', color: '#a98a6d'},
  is_temperate: {label: 'Áreas temperadas', short: 'Temperado', icon: 'Plant', color: '#8fc466'},
  is_taiga: {label: 'Taiga', short: 'Taiga', icon: 'TreeEvergreen', color: '#6fa7a0'},
  is_overworld: {label: 'Qualquer lugar', short: 'Todo lugar', icon: 'GlobeHemisphereWest', color: '#a9b3cf'},
  is_floral: {label: 'Campos floridos', short: 'Flores', icon: 'Flower', color: '#e88fb4'},
  is_rainforest: {label: 'Floresta tropical', short: 'Tropical', icon: 'TreePalm', color: '#3fa66a'},
  'nether/is_mountain': {label: 'Nether', short: 'Nether', icon: 'Mountains', color: '#d98245'},
  is_freezing: {label: 'Lugares gelados', short: 'Gelo', icon: 'TreeEvergreen', color: '#bfe0ec'},
  is_frozen_ocean: {label: 'Oceano congelado', short: 'Oceano', icon: 'Waves', color: '#9fc7ee'},
  is_cold_ocean: {label: 'Oceano frio', short: 'Oceano', icon: 'Waves', color: '#3f74d6'},
  is_warm_ocean: {label: 'Oceano quente', short: 'Oceano', icon: 'Waves', color: '#58c2c0'},
  is_coast: {label: 'Costa', short: 'Costa', icon: 'Island', color: '#58c2c0'},
  is_beach: {label: 'Praia', short: 'Praia', icon: 'Island', color: '#e0c06a'},
  is_tropical_island: {label: 'Ilha tropical', short: 'Ilhas', icon: 'TreePalm', color: '#58c2c0'},
  is_arid: {label: 'Lugares áridos', short: 'Árido', icon: 'Cactus', color: '#e0c06a'},
  is_lush: {label: 'Cavernas exuberantes', short: 'Cavernas', icon: 'Plant', color: '#7fbf5a'},
  is_deep_dark: {label: 'Escuridão profunda', short: 'Escuridão', icon: 'Diamond', color: '#4f8a94'},
  is_spooky: {label: 'Lugares assombrados', short: 'Sombrio', icon: 'Tree', color: '#9d86c9'},
  is_magical: {label: 'Lugares mágicos', short: 'Mágico', icon: 'Flower', color: '#c59be8'},
  is_volcanic: {label: 'Vulcão', short: 'Vulcão', icon: 'Mountains', color: '#e0664a'},
  is_tundra: {label: 'Tundra', short: 'Tundra', icon: 'TreeEvergreen', color: '#bfe0ec'},
  is_mushroom: {label: 'Campos de cogumelos', short: 'Cogumelos', icon: 'Plant', color: '#d98aa0'},
  is_end: {label: 'End', short: 'End', icon: 'Cloud', color: '#d9d49a'},
  floral_meadow: {label: 'Campo florido', short: 'Flores', icon: 'Flower', color: '#e88fb4'},
};

/** Aceita `#cobblemon:is_ocean`, `cobblemon:is_ocean` e `#cobblemon:nether/is_mountain`. */
export function biomeInfo(id: string): BiomeInfo {
  const key = id
    .trim()
    .replace(/^#/, '')
    .replace(/^cobblemon:/, '')
    .replace(/^minecraft:/, '');
  return BIOMES[key] ?? FALLBACK;
}
