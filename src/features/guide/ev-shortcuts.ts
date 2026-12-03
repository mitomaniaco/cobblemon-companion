import type {TrainingStatKey} from '../../platform/api';

export type EvShortcut = {
  /** Item segurado: cada vitória rende +8 EVs do atributo. */
  heldItemId: string;
  /** Vitamina: +10 EVs do atributo a cada uso. */
  vitaminId: string;
};

/** Regra fixa do jogo, conferida no código do mod: um item segurado e uma vitamina por atributo. */
export const EV_SHORTCUTS: Record<TrainingStatKey, EvShortcut> = {
  hp: {heldItemId: 'cobblemon:power_weight', vitaminId: 'cobblemon:hp_up'},
  atk: {heldItemId: 'cobblemon:power_bracer', vitaminId: 'cobblemon:protein'},
  def: {heldItemId: 'cobblemon:power_belt', vitaminId: 'cobblemon:iron'},
  spa: {heldItemId: 'cobblemon:power_lens', vitaminId: 'cobblemon:calcium'},
  spd: {heldItemId: 'cobblemon:power_band', vitaminId: 'cobblemon:zinc'},
  spe: {heldItemId: 'cobblemon:power_anklet', vitaminId: 'cobblemon:carbos'},
};

export function evShortcut(stat: TrainingStatKey): EvShortcut {
  return EV_SHORTCUTS[stat];
}
