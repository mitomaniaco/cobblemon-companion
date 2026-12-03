'use strict';

// Mapeamento bidirecional entre ids de item do Cobblemon e chaves do Showdown quando o nome diverge.
const COBBLEMON_TO_SHOWDOWN_ITEM = Object.freeze({
  charcoalstick: 'charcoal',
});

const SHOWDOWN_TO_COBBLEMON_ITEM = Object.freeze({
  charcoal: 'charcoal_stick',
});

/** Converte id do Cobblemon (`cobblemon:charcoal_stick`) na chave do catálogo (`charcoal`), ou null se fora do catálogo. */
function heldItemCatalogKey(itemId, compatibility) {
  if (typeof itemId !== 'string' || !itemId.startsWith('cobblemon:') || !compatibility?.items) return null;
  const rawKey = itemId.slice('cobblemon:'.length).replace(/_/g, '');
  if (Object.hasOwn(compatibility.items, rawKey)) return rawKey;
  const alias = Object.hasOwn(COBBLEMON_TO_SHOWDOWN_ITEM, rawKey) ? COBBLEMON_TO_SHOWDOWN_ITEM[rawKey] : null;
  return alias && Object.hasOwn(compatibility.items, alias) ? alias : null;
}

/** Nome do item no catálogo do Showdown, ou null se fora do subconjunto compatível. */
function heldItemCatalogName(itemId, compatibility) {
  const key = heldItemCatalogKey(itemId, compatibility);
  return key === null ? null : compatibility.items[key].name;
}

/** Converte chave/nome do Showdown no id canônico do Cobblemon (`charcoal` → `cobblemon:charcoal_stick`). */
function cobblemonItemId(showdownId, name) {
  if (Object.hasOwn(SHOWDOWN_TO_COBBLEMON_ITEM, showdownId)) return `cobblemon:${SHOWDOWN_TO_COBBLEMON_ITEM[showdownId]}`;
  const slug = String(name)
    .toLowerCase()
    .replace(/['.]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `cobblemon:${slug}`;
}

module.exports = {
  cobblemonItemId,
  heldItemCatalogKey,
  heldItemCatalogName,
};
