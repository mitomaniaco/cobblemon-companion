import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Plugin} from 'vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PACKS_DIR = path.join(ROOT_DIR, 'data', 'packs');
const FALLBACK_MANIFEST_PATH = path.join(ROOT_DIR, 'data', 'compat', 'manifest.json');
const VIRTUAL_ID = 'virtual:display-dex';
const RESOLVED_ID = `\0${VIRTUAL_ID}`;
const TYPES = new Set([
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
]);

const dexId = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

type Named = {name: string};
type CalcGeneration = {
  species: Iterable<Named & {types: string[]; baseStats: Record<'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe', number>}>;
  moves: Iterable<Named & {type: string; category: string; basePower: number}>;
  abilities: Iterable<Named>;
  natures: Iterable<Named & {plus?: string; minus?: string}>;
};

function collectCobblemonSpeciesSlugs(): Set<string> {
  const slugs = new Set<string>();
  const addManifest = (manifestPath: string) => {
    if (!fs.existsSync(manifestPath)) return;
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {species?: Record<string, unknown>};
    for (const slug of Object.keys(manifest.species ?? {})) slugs.add(slug);
  };
  if (fs.existsSync(PACKS_DIR)) {
    for (const entry of fs.readdirSync(PACKS_DIR, {withFileTypes: true})) {
      if (!entry.isDirectory()) continue;
      const packDir = path.join(PACKS_DIR, entry.name);
      const packJsonPath = path.join(packDir, 'pack.json');
      if (!fs.existsSync(packJsonPath)) continue;
      const descriptor = JSON.parse(fs.readFileSync(packJsonPath, 'utf8')) as {paths?: {compatDir?: string}};
      const compatDir = path.resolve(packDir, descriptor.paths?.compatDir ?? 'compat');
      addManifest(path.join(compatDir, 'manifest.json'));
    }
  }
  if (slugs.size === 0) addManifest(FALLBACK_MANIFEST_PATH);
  return slugs;
}

function buildDisplayDex() {
  const require = createRequire(import.meta.url);
  const generation = require('@smogon/calc').Generations.get(9) as CalcGeneration;
  const species: Record<string, {name: string; types: string[]; baseStats: Record<'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe', number>}> =
    {};
  const moves: Record<string, {name: string; type: string; category: string; basePower: number}> = {};
  const abilities: Record<string, string> = {};
  const natures: Record<string, {name: string; plus: string | null; minus: string | null}> = {};

  // União das espécies de todos os modpacks registrados (manifestos em data/packs/*) e suas formas alternativas no calc, sem Mega, Gmax, Primal nem Totem.
  const cobblemonSpecies = collectCobblemonSpeciesSlugs();
  const calcSpecies = [...generation.species];
  const baseNames = calcSpecies.filter((entry) => cobblemonSpecies.has(dexId(entry.name))).map((entry) => entry.name);
  const excludedToken = (name: string) => name.split('-').some((token) => ['Mega', 'Gmax', 'Primal', 'Totem'].includes(token));
  for (const entry of calcSpecies) {
    const isBase = cobblemonSpecies.has(dexId(entry.name));
    const isForm = baseNames.some((baseName) => entry.name.startsWith(`${baseName}-`)) && !excludedToken(entry.name);
    if (!isBase && !isForm) continue;
    const {hp, atk, def, spa, spd, spe} = entry.baseStats;
    species[dexId(entry.name)] = {
      name: entry.name,
      types: entry.types.filter((type) => TYPES.has(type)),
      baseStats: {hp, atk, def, spa, spd, spe},
    };
  }
  for (const entry of generation.moves) {
    if (!TYPES.has(entry.type)) continue;
    moves[dexId(entry.name)] = {name: entry.name, type: entry.type, category: entry.category, basePower: entry.basePower};
  }
  for (const entry of generation.abilities) abilities[dexId(entry.name)] = entry.name;
  for (const entry of generation.natures) {
    const neutral = !entry.plus || !entry.minus || entry.plus === entry.minus;
    natures[dexId(entry.name)] = {
      name: entry.name,
      plus: neutral ? null : (entry.plus ?? null),
      minus: neutral ? null : (entry.minus ?? null),
    };
  }

  return {species, moves, abilities, natures};
}

/** Módulo virtual com nomes, tipos e poder do Showdown (@smogon/calc, geração 9), só para exibição. */
export function displayDex(): Plugin {
  return {
    name: 'display-dex',
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    load(id) {
      return id === RESOLVED_ID ? `export default ${JSON.stringify(buildDisplayDex())};` : null;
    },
  };
}
