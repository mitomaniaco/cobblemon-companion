import {getActivePackCatalog} from '../platform/pack-store';
import {moveDisplay, titleCaseId} from './dex';

const COBBLEMON_TO_SHOWDOWN_ITEM: Readonly<Record<string, string>> = {
  charcoalstick: 'charcoal',
};

/**
 * Nome do item no catálogo compatível, ou `null` se o id não mapeia. Mesma regra do adaptador do cálculo:
 * `cobblemon:focus_sash` vira `focussash` e respeita aliases oficiais (`charcoal_stick` → `charcoal`).
 */
export function heldItemCatalogName(id: string): string | null {
  if (!id.startsWith('cobblemon:')) return null;
  const items = getActivePackCatalog().items;
  const rawKey = id.slice('cobblemon:'.length).replace(/_/g, '');
  const key = Object.hasOwn(items, rawKey)
    ? rawKey
    : Object.hasOwn(COBBLEMON_TO_SHOWDOWN_ITEM, rawKey)
      ? COBBLEMON_TO_SHOWDOWN_ITEM[rawKey]
      : null;
  const name = key !== null && Object.hasOwn(items, key) ? items[key].name : undefined;
  return typeof name === 'string' && name.length > 0 ? name : null;
}

/** Nome do golpe: catálogo compatível, depois dados do Showdown (corrige `Calmmind` → `Calm Mind`), depois o id em title case. */
export function moveLabel(id: string): string {
  return moveDisplay(id).name;
}

export function itemLabel(id: string): string {
  return heldItemCatalogName(id) ?? titleCaseId(id);
}
