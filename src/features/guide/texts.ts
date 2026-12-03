import {dexId} from '../../domain/dex';
import {getActivePackTexts} from '../../platform/pack-store';

type MoveText = {
  pp: number | null;
  /** Precisão em % (1-100). `null` = o dado não traz número: golpe que nunca erra (`accuracy: true` no Showdown), golpe sem teste de precisão ou golpe fora do catálogo. Nunca 0. */
  accuracy: number | null;
  description: string | null;
};

const NO_TEXT: MoveText = {pp: null, accuracy: null, description: null};

/** PP base, precisão e descrição em português de um golpe; sem dados vira `{pp: null, accuracy: null, description: null}`. */
export function moveText(moveId: string): MoveText {
  const moves = getActivePackTexts().moves;
  const key = dexId(moveId);
  return Object.hasOwn(moves, key) ? moves[key] : NO_TEXT;
}

export function abilityDescription(abilityId: string): string | null {
  const abilities = getActivePackTexts().abilities;
  const key = dexId(abilityId);
  return Object.hasOwn(abilities, key) ? abilities[key] : null;
}
