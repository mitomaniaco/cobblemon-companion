// Resolução compartilhada de fontes de um modpack (JAR do Cobblemon, showdown.zip, OpenLoader ZIPs e pack.json).
// Somente leitura; nunca acessa saves ou config.json do jogador.
import fs from 'node:fs';
import path from 'node:path';
import {strFromU8} from 'fflate';
import {classifyProviderEntries, collectJarProvider, sha256, unzipSelected} from './jar.mjs';
import {parseModIds} from './spawn-data.mjs';

export const DEFAULT_PACK_ID = 'all-the-mons';
const MODS_TOML_PATHS = ['META-INF/neoforge.mods.toml', 'META-INF/mods.toml'];
const SHOWDOWN_ZIP_PATHS = ['data/cobblemon/showdown.zip', 'assets/cobblemon/showdown.zip'];

const DEFAULT_GENERATOR = Object.freeze({
  disableMonsScript: 'kubejs/server_scripts/Tweaks/disable_mons.js',
  catchRestrictionsScript: 'kubejs/startup_scripts/catch_restrictions.js',
  rctServerConfig: ['config/rctmod-server.toml'],
  requireLevelCapConfig: true,
  baseMoves: null,
  abilityCatalog: null,
});

/** Lê `data/packs/<packId>/pack.json` e devolve os caminhos absolutos de entrada/saída para os geradores. */
export function resolvePackPaths(root, packId = DEFAULT_PACK_ID) {
  const packDir = path.join(root, 'data', 'packs', packId);
  const descriptorPath = path.join(packDir, 'pack.json');
  if (!fs.existsSync(descriptorPath)) throw new Error(`perfil de modpack não encontrado: data/packs/${packId}/pack.json`);
  const descriptor = JSON.parse(fs.readFileSync(descriptorPath, 'utf8'));
  const rel = (value, fallback) => path.resolve(packDir, typeof value === 'string' && value.length > 0 ? value : fallback);
  const paths = {
    packDir,
    descriptorPath,
    catalog: rel(descriptor.paths?.catalog, 'combat-compatibility.json'),
    compatDir: rel(descriptor.paths?.compatDir, 'compat'),
    guideDir: rel(descriptor.paths?.guideDir, 'guide'),
    spawnsDir: rel(descriptor.paths?.spawnsDir, 'spawns'),
  };
  const rawGen = descriptor.generator && typeof descriptor.generator === 'object' ? descriptor.generator : {};
  const generator = {
    disableMonsScript: Object.hasOwn(rawGen, 'disableMonsScript') ? rawGen.disableMonsScript : DEFAULT_GENERATOR.disableMonsScript,
    catchRestrictionsScript: Object.hasOwn(rawGen, 'catchRestrictionsScript')
      ? rawGen.catchRestrictionsScript
      : DEFAULT_GENERATOR.catchRestrictionsScript,
    rctServerConfig: Array.isArray(rawGen.rctServerConfig) ? rawGen.rctServerConfig : DEFAULT_GENERATOR.rctServerConfig,
    requireLevelCapConfig:
      typeof rawGen.requireLevelCapConfig === 'boolean' ? rawGen.requireLevelCapConfig : DEFAULT_GENERATOR.requireLevelCapConfig,
    baseMoves:
      typeof rawGen.baseMoves === 'string' ? path.resolve(packDir, rawGen.baseMoves) : path.join(paths.compatDir, 'base-moves.json'),
    abilityCatalog: typeof rawGen.abilityCatalog === 'string' ? path.resolve(packDir, rawGen.abilityCatalog) : null,
  };
  return {packId, descriptor, paths, generator};
}

/** Lê os `modId`s declarados em `META-INF/neoforge.mods.toml` ou `META-INF/mods.toml` de um JAR. */
function readJarModIds(jarPath) {
  const entries = unzipSelected(jarPath, (name) => MODS_TOML_PATHS.includes(name));
  const ids = new Set();
  for (const tomlPath of MODS_TOML_PATHS) {
    if (!entries[tomlPath]) continue;
    for (const id of parseModIds(strFromU8(entries[tomlPath]))) ids.add(id);
  }
  return [...ids];
}

/**
 * Localiza exatamente um JAR cujo `mods.toml`/`neoforge.mods.toml` declara `modId = "cobblemon"`.
 * Funciona tanto em NeoForge (`Cobblemon-neoforge-*.jar`) quanto em Forge/backports (`Sunlit_Cobblebackported-*.jar`).
 */
export function findCobblemonJar(modsDirectory, jars) {
  const sorted = [...jars].sort();
  const candidates = sorted.filter((name) => /cobble/i.test(name));
  const matches = [];
  for (const jar of candidates) {
    if (readJarModIds(path.join(modsDirectory, jar)).includes('cobblemon')) matches.push(jar);
  }
  if (matches.length === 0) {
    for (const jar of sorted) {
      if (candidates.includes(jar)) continue;
      if (readJarModIds(path.join(modsDirectory, jar)).includes('cobblemon')) matches.push(jar);
    }
  }
  if (matches.length !== 1) throw new Error(`esperado exatamente um JAR do Cobblemon, encontrado ${matches.length}`);
  return matches[0];
}

/** Extrai o `showdown.zip` embutido no JAR do Cobblemon (suporta `data/cobblemon/` e `assets/cobblemon/`). */
export function readShowdownZip(cobblemonJarPath) {
  const entries = unzipSelected(cobblemonJarPath, (name) => SHOWDOWN_ZIP_PATHS.includes(name));
  for (const entryPath of SHOWDOWN_ZIP_PATHS) {
    if (entries[entryPath]) return {entryPath, bytes: entries[entryPath]};
  }
  throw new Error('showdown.zip ausente no JAR do Cobblemon');
}

function isInside(parent, candidate) {
  const rel = path.relative(parent, candidate);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

/**
 * Descobre datapacks em `.zip` carregados por OpenLoader (`config/openloader/advanced_options.json`, incluindo
 * `additionalFolders` como `resourcepacks`) ou em `datapacks/`. Ordem determinística por caminho relativo.
 */
export function discoverOpenLoaderDataZips(instance) {
  const root = path.resolve(instance);
  const folders = new Set(['config/openloader/data', 'datapacks']);
  const openLoaderOptionsPath = path.join(root, 'config', 'openloader', 'advanced_options.json');
  if (fs.existsSync(openLoaderOptionsPath)) {
    try {
      const options = JSON.parse(fs.readFileSync(openLoaderOptionsPath, 'utf8'));
      if (options?.dataPacks?.enabled === true && Array.isArray(options.dataPacks.additionalFolders)) {
        for (const folder of options.dataPacks.additionalFolders) {
          if (typeof folder !== 'string' || folder.trim().length === 0) continue;
          const resolved = path.resolve(root, folder.trim());
          if (isInside(root, resolved)) folders.add(path.relative(root, resolved).split(path.sep).join('/'));
        }
      }
    } catch {
      /* configuração OpenLoader ilegível: segue com as pastas padrão */
    }
  }

  const found = [];
  const seenFiles = new Set();
  for (const folder of [...folders].sort()) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
    for (const entry of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.zip')) continue;
      const fullPath = path.join(dir, entry.name);
      if (seenFiles.has(fullPath)) continue;
      seenFiles.add(fullPath);
      const dataEntries = unzipSelected(fullPath, (name) => name.startsWith('data/'));
      if (Object.keys(dataEntries).length === 0) continue;
      const label = `${folder}/${entry.name}`;
      found.push({label, file: fullPath, sha256: sha256(fs.readFileSync(fullPath))});
    }
  }
  return found.sort((a, b) => (a.label < b.label ? -1 : 1));
}

/** Provedores de espécies/Showdown vindos de datapacks `.zip` (OpenLoader / datapacks). */
export function collectZipDataProviders(instance) {
  const providers = [];
  for (const zip of discoverOpenLoaderDataZips(instance)) {
    const provider = classifyProviderEntries(collectJarProvider(zip.file), zip.label);
    if (
      Object.keys(provider.species).length + provider.additions.length > 0 ||
      Object.keys(provider.showdown).length > 0 ||
      provider.battleActions !== null ||
      provider.heldItemOverrides.length > 0
    ) {
      provider.sha256 = zip.sha256;
      providers.push(provider);
    }
  }
  return providers;
}
