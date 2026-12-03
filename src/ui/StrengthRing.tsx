import type {CSSProperties} from 'react';
import {PokemonArtwork} from './PokemonArtwork';
import styles from './StrengthRing.module.css';

export type StrengthTone = 'good' | 'mid' | 'bad';

/** Cor do anel pela proporção de adversários vencidos: 2/3 ou mais é bom, 1/3 ou mais é médio. */
export function strengthTone(wins: number, total: number): StrengthTone {
  if (total <= 0) return 'bad';
  const ratio = wins / total;
  if (ratio >= 2 / 3) return 'good';
  if (ratio >= 1 / 3) return 'mid';
  return 'bad';
}

export interface StrengthRingProps {
  speciesId: string;
  formId: string;
  shiny?: boolean | null;
  wins: number;
  total: number;
  name: string;
  /** Momento do anel, por exemplo "hoje" ou "no Nv. 36". */
  when: string;
}

/** Arte dentro do anel de força, com o número de vitórias no selo. */
export function StrengthRing({speciesId, formId, shiny, wins, total, name, when}: StrengthRingProps) {
  const label = `${name} ${when}: vence ${wins} de ${total}`;
  const percent = total > 0 ? (Math.max(0, Math.min(wins, total)) / total) * 100 : 0;
  const tone = strengthTone(wins, total);
  const toneVar = tone === 'good' ? '--color-success' : tone === 'mid' ? '--color-accent-bright' : '--color-error';
  const style = {'--p': percent, '--ring': `var(${toneVar})`} as CSSProperties;
  return (
    <span className={styles.ring} style={style} role="img" aria-label={label} data-tooltip={label} data-tone={tone} data-strength-ring>
      <span className={styles.art}>
        <PokemonArtwork speciesId={speciesId} formId={formId} shiny={shiny} variant="fill" />
      </span>
      <b data-overlap="ok">{wins}</b>
    </span>
  );
}
