import type {PackCatalogSummary, PackContext, PackMeta, PackTexts} from './api';

const EMPTY_PACK_META: PackMeta = {
  id: 'all-the-mons',
  name: 'All the Mons',
  minecraftVersion: '',
  loader: 'neoforge',
  cobblemonVersion: '',
  showdownVersion: '',
  rulesetId: '',
  primarySeries: null,
  capabilities: {
    campaign: false,
    levelCap: false,
    pikaStar: false,
    catchLevelRule: false,
  },
};

const EMPTY_PACK_CATALOG: PackCatalogSummary = {
  ruleset: {id: '', cobblemonVersion: '', showdownVersion: '', calcVersion: ''},
  species: {},
  moves: {},
  items: {},
  abilities: {},
  natures: {},
};

const EMPTY_PACK_TEXTS: PackTexts = {
  moves: {},
  abilities: {},
};

const EMPTY_PACK_CONTEXT: PackContext = {
  pack: EMPTY_PACK_META,
  iconDataUrl: null,
  availablePacks: [],
  catalog: EMPTY_PACK_CATALOG,
  campaign: {},
  evolutionLines: {},
  evolutionBranches: {},
  texts: EMPTY_PACK_TEXTS,
};

let activeContext: PackContext = EMPTY_PACK_CONTEXT;
let activeVersion = 0;

/** Atualiza o contexto ativo do modpack entregue pela ponte Electron (ou setup de testes). */
export function setActivePackContext(context: PackContext): void {
  activeContext = context;
  activeVersion += 1;
}

export function getActivePackContext(): PackContext {
  return activeContext;
}

export function getActivePackCatalog(): PackCatalogSummary {
  return activeContext.catalog;
}

export function getActivePackTexts(): PackTexts {
  return activeContext.texts;
}

export function getActivePackVersion(): number {
  return activeVersion;
}
