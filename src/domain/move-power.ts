import {dexId} from './dex';

/**
 * Golpes cujo poder não é fixo: a conta usa uma base que depende do alvo ou do estado da batalha.
 * A linha do golpe troca o número do poder por "varia"; o dano calculado continua aparecendo.
 */
const VARIABLE_POWER_MOVES = new Set([
  'lowkick',
  'grassknot',
  'electroball',
  'gyroball',
  'heavyslam',
  'heatcrash',
  'fling',
  'magnitude',
  'wringout',
  'crushgrip',
  'hardpress',
]);

export function hasVariablePower(moveId: string | null | undefined): boolean {
  if (moveId === null || moveId === undefined || moveId === '') return false;
  return VARIABLE_POWER_MOVES.has(dexId(moveId));
}

/** Poder para a linha do golpe: número quando fixo, "varia" quando depende do alvo/estado. */
export function movePowerLabel(moveId: string | null | undefined, power: number | null | undefined): number | 'varia' | null {
  return hasVariablePower(moveId) ? 'varia' : (power ?? null);
}
