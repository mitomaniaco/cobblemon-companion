'use strict';

const fs = require('node:fs');
const path = require('node:path');
const calcPackage = require('@smogon/calc/package.json');
const {DEFAULT_CONFIG_PATH, DEFAULT_PACK_ID, readConfiguredPackId} = require('./save-source.cjs');

const CALC_VERSION = '0.11.0';
const PACKS_ROOT = path.resolve(__dirname, '../../data/packs');
const CAPABILITY_KEYS = Object.freeze(['campaign', 'levelCap', 'pikaStar', 'catchLevelRule']);
const VALID_LOADERS = new Set(['neoforge', 'forge', 'fabric']);

/** Allowlist explícita de perfis revisados e versionados. Perfil fora desta lista é recusado (fail-closed). */
const REGISTERED_PACK_IDS = Object.freeze(['all-the-mons', 'society-sunlit-cobblemon']);

const packCache = new Map();

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    throw new Error(`Perfil de modpack: não foi possível ler ${label}`);
  }
}

function validatePackDescriptor(raw, expectedId, packDir) {
  if (!isRecord(raw) || raw.schemaVersion !== 1) throw new Error(`Perfil ${expectedId}: schemaVersion inválido`);
  if (raw.id !== expectedId) throw new Error(`Perfil ${expectedId}: id divergente no pack.json`);
  for (const field of ['name', 'minecraftVersion', 'cobblemonVersion', 'showdownVersion', 'rulesetId']) {
    if (typeof raw[field] !== 'string' || raw[field].trim().length === 0) {
      throw new Error(`Perfil ${expectedId}: campo ${field} ausente ou inválido`);
    }
  }
  if (!VALID_LOADERS.has(raw.loader)) throw new Error(`Perfil ${expectedId}: loader não suportado`);
  if (raw.primarySeries !== null && (typeof raw.primarySeries !== 'string' || raw.primarySeries.trim().length === 0)) {
    throw new Error(`Perfil ${expectedId}: primarySeries inválido`);
  }
  if (!isRecord(raw.capabilities)) throw new Error(`Perfil ${expectedId}: capabilities ausente`);
  for (const key of CAPABILITY_KEYS) {
    if (typeof raw.capabilities[key] !== 'boolean') throw new Error(`Perfil ${expectedId}: capabilities.${key} precisa ser booleano`);
  }
  for (const key of Object.keys(raw.capabilities)) {
    if (!CAPABILITY_KEYS.includes(key)) throw new Error(`Perfil ${expectedId}: capability não suportada (${key})`);
  }
  const pathsRaw = isRecord(raw.paths) ? raw.paths : {};
  const resolveRel = (rel, fallback) => path.resolve(packDir, typeof rel === 'string' && rel.length > 0 ? rel : fallback);
  const paths = Object.freeze({
    catalog: resolveRel(pathsRaw.catalog, 'combat-compatibility.json'),
    compatDir: resolveRel(pathsRaw.compatDir, 'compat'),
    guideDir: resolveRel(pathsRaw.guideDir, 'guide'),
    spawnsDir: resolveRel(pathsRaw.spawnsDir, 'spawns'),
  });
  const meta = Object.freeze({
    id: raw.id,
    name: raw.name,
    minecraftVersion: raw.minecraftVersion,
    loader: raw.loader,
    cobblemonVersion: raw.cobblemonVersion,
    showdownVersion: raw.showdownVersion,
    rulesetId: raw.rulesetId,
    primarySeries: raw.primarySeries,
    capabilities: Object.freeze({...raw.capabilities}),
  });
  return {meta, paths};
}

function validateCatalog(catalog, meta) {
  if (calcPackage.version !== CALC_VERSION) {
    throw new Error(`Real damage requires @smogon/calc ${CALC_VERSION}`);
  }
  if (
    !isRecord(catalog) ||
    catalog.schemaVersion !== 2 ||
    !isRecord(catalog.ruleset) ||
    catalog.ruleset.calcVersion !== CALC_VERSION ||
    catalog.ruleset.id !== meta.rulesetId
  ) {
    throw new Error(`Catálogo de compatibilidade do perfil ${meta.id} não corresponde ao ruleset revisado`);
  }
  return catalog;
}

function loadPackFromDisk(packId, packsRoot = PACKS_ROOT, allowedIds = REGISTERED_PACK_IDS) {
  if (typeof packId !== 'string' || !allowedIds.includes(packId)) {
    throw new Error(`Perfil de modpack não suportado ou não revisado: ${String(packId)}`);
  }
  const packDir = path.join(packsRoot, packId);
  const raw = readJson(path.join(packDir, 'pack.json'), `pack.json (${packId})`);
  const {meta, paths} = validatePackDescriptor(raw, packId, packDir);
  const catalog = validateCatalog(readJson(paths.catalog, `catálogo (${packId})`), meta);

  let guideCache = null;
  let spawnCache = null;
  let advancementsCache = null;
  let textsCache = null;

  const loadGuideData = () => {
    if (guideCache) return guideCache;
    const read = (name) => readJson(path.join(paths.guideDir, `${name}.json`), `${name}.json (${packId})`);
    const readOptional = (name) => {
      const file = path.join(paths.guideDir, `${name}.json`);
      return fs.existsSync(file) ? readJson(file, `${name}.json (${packId})`) : null;
    };
    guideCache = {
      trainers: read('trainers'),
      series: read('series'),
      campaign: read('campaign'),
      learnsets: read('learnsets'),
      evolutions: read('evolutions'),
      forms: read('forms'),
      evYields: readOptional('ev-yields'),
      compatibility: catalog,
      pack: meta,
    };
    return guideCache;
  };
  const loadSpawnData = () => {
    if (spawnCache) return spawnCache;
    const read = (name) => readJson(path.join(paths.spawnsDir, `${name}.json`), `${name}.json (${packId})`);
    spawnCache = {pools: read('spawn-pools'), biomes: read('biomes'), rules: read('capture-rules')};
    return spawnCache;
  };
  const loadDefeatAdvancements = () => {
    if (advancementsCache) return advancementsCache;
    advancementsCache = readJson(path.join(paths.guideDir, 'advancements.json'), `advancements.json (${packId})`);
    return advancementsCache;
  };
  const loadTexts = () => {
    if (textsCache) return textsCache;
    textsCache = readJson(path.join(paths.guideDir, 'texts.json'), `texts.json (${packId})`);
    return textsCache;
  };

  return {meta, paths, catalog, loadGuideData, loadSpawnData, loadDefeatAdvancements, loadTexts};
}

function getPack(packId = DEFAULT_PACK_ID, options = {}) {
  const packsRoot = options.packsRoot || PACKS_ROOT;
  const allowedIds = options.allowedIds || REGISTERED_PACK_IDS;
  if (packsRoot === PACKS_ROOT && allowedIds === REGISTERED_PACK_IDS) {
    const cached = packCache.get(packId);
    if (cached) return cached;
    const loaded = loadPackFromDisk(packId, packsRoot, allowedIds);
    packCache.set(packId, loaded);
    return loaded;
  }
  return loadPackFromDisk(packId, packsRoot, allowedIds);
}

function listAvailablePacks(options = {}) {
  const allowedIds = options.allowedIds || REGISTERED_PACK_IDS;
  return allowedIds.map((id) => {
    const {meta} = getPack(id, options);
    return {id: meta.id, name: meta.name};
  });
}

function resolveActivePackId({configPath = DEFAULT_CONFIG_PATH, dataSource = 'save'} = {}) {
  if (dataSource === 'demo') return DEFAULT_PACK_ID;
  return readConfiguredPackId(configPath);
}

/** Contexto público do perfil ativo para o renderer (metadados, capacidades, catálogo, campanha e textos). */
function buildEvolutionLines(evolutions) {
  const parents = new Map();
  const children = new Map();
  for (const [slug, list] of Object.entries(evolutions ?? {})) {
    for (const evolution of list) {
      if (evolution.toFormId !== 'normal') continue;
      const target = evolution.to.replace(/^[^:]+:/, '');
      if (!parents.has(target)) parents.set(target, slug);
      if (!children.has(slug)) children.set(slug, []);
      children.get(slug).push(evolution);
    }
  }
  const requirement = (evolution) => {
    const level = /level\(minLevel=(\d+)\)/.exec(evolution.requirement ?? '')?.[1];
    const item = /requiredContext=([^\s;]+)/.exec(evolution.requirement ?? '')?.[1];
    const condition = /friendship/.test(evolution.requirement ?? '')
      ? 'amizade'
      : /time_range/.test(evolution.requirement ?? '')
        ? 'horário'
        : /biome/.test(evolution.requirement ?? '')
          ? 'bioma'
          : /has_move/.test(evolution.requirement ?? '')
            ? 'golpe'
            : /trade/.test(evolution.requirement ?? '')
              ? 'troca'
              : /held_item/.test(evolution.requirement ?? '')
                ? 'item'
                : null;
    return {level: level === undefined ? null : Number(level), itemId: item ?? null, condition};
  };
  const lines = {};
  for (const slug of Object.keys(evolutions ?? {})) {
    const ancestors = [];
    let current = slug;
    const seen = new Set();
    while (parents.has(current) && !seen.has(current) && ancestors.length < 2) {
      seen.add(current);
      current = parents.get(current);
      ancestors.unshift(current);
    }
    const slugs = [...ancestors, slug];
    let last = slug;
    while (slugs.length < 3) {
      const next = (children.get(last) ?? []).find((evolution) => evolution.toFormId === 'normal');
      if (!next) break;
      const target = next.to.replace(/^[^:]+:/, '');
      slugs.push(target);
      last = target;
    }
    const path = slugs.map((stageSlug, index) => {
      if (index === 0) return {speciesId: `cobblemon:${stageSlug}`, level: null, itemId: null, condition: null};
      const evolution = (children.get(slugs[index - 1]) ?? []).find((candidate) => candidate.to.replace(/^[^:]+:/, '') === stageSlug);
      return {speciesId: `cobblemon:${stageSlug}`, ...requirement(evolution ?? {})};
    });
    if (path.length > 0) lines[slug] = path;
  }
  return lines;
}

/** Até três finais de um ramo (Eevee): artes empilhadas ao lado da linha principal. */
function buildEvolutionBranches(evolutions) {
  const branches = {};
  for (const [slug, list] of Object.entries(evolutions ?? {})) {
    const choices = list.filter((evolution) => evolution.toFormId === 'normal');
    if (choices.length <= 1) continue;
    branches[slug] = choices.slice(0, 3).map((evolution) => {
      const level = /level\(minLevel=(\d+)\)/.exec(evolution.requirement ?? '')?.[1];
      const item = /requiredContext=([^\s;]+)/.exec(evolution.requirement ?? '')?.[1];
      return {
        speciesId: evolution.to,
        level: level === undefined ? null : Number(level),
        itemId: item ?? null,
        condition: /friendship/.test(evolution.requirement ?? '')
          ? 'amizade'
          : /time_range/.test(evolution.requirement ?? '')
            ? 'horário'
            : /biome/.test(evolution.requirement ?? '')
              ? 'bioma'
              : /has_move/.test(evolution.requirement ?? '')
                ? 'golpe'
                : /trade/.test(evolution.requirement ?? '')
                  ? 'troca'
                  : null,
      };
    });
  }
  return branches;
}

function buildPackContext(packId = DEFAULT_PACK_ID, options = {}) {
  const pack = getPack(packId, options);
  const guide = pack.loadGuideData();
  const texts = pack.loadTexts();
  return {
    pack: pack.meta,
    iconDataUrl: typeof options.iconDataUrl === 'string' ? options.iconDataUrl : null,
    availablePacks: listAvailablePacks(options),
    catalog: {
      ruleset: {
        id: pack.catalog.ruleset.id,
        cobblemonVersion: pack.catalog.ruleset.cobblemonVersion,
        showdownVersion: pack.catalog.ruleset.showdownVersion,
        calcVersion: pack.catalog.ruleset.calcVersion,
      },
      species: pack.catalog.species,
      moves: pack.catalog.moves,
      items: pack.catalog.items,
      abilities: pack.catalog.abilities,
      natures: pack.catalog.natures,
    },
    campaign: guide.campaign,
    evolutionLines: buildEvolutionLines(guide.evolutions),
    evolutionBranches: buildEvolutionBranches(guide.evolutions),
    texts,
  };
}

module.exports = {
  buildPackContext,
  getPack,
  listAvailablePacks,
  resolveActivePackId,
};
