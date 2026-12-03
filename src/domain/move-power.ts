import {dexId} from './dex';

/**
 * Golpes cujo poder não é fixo: a conta usa uma base que depende do alvo ou do estado da batalha.
 * Nestes, a tela mostra "⚡ varia" em vez de um percentual que pareceria definitivo.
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
