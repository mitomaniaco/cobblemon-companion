import styles from './MoveMeta.module.css';
import {MovePpMeta} from './MovePpMeta';

export interface MoveMetaProps {
  pp: number | null | undefined;
  ppUps: number | null;
  /** Precisão em %; `null` esconde o número (nunca mostra 0%). */
  accuracy: number | null;
}

/** Fecha a linha de dados do golpe: PP, os três pontos de PP Up e a precisão. */
export function MoveMeta({pp, ppUps, accuracy}: MoveMetaProps) {
  return (
    <>
      <MovePpMeta pp={pp} ppUps={ppUps} />
      {accuracy !== null && (
        <span className={styles.accuracy} role="img" aria-label={`Precisão ${accuracy}%`} data-tooltip="Precisão">
          {accuracy}%
        </span>
      )}
    </>
  );
}
