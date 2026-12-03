import {ArrowUp, ArrowsLeftRight, CheckFat, Info} from '@phosphor-icons/react';
import {itemLabel} from '../../domain/catalog-labels';
import {dexId} from '../../domain/dex';
import {ItemIcon, PokeBallMark} from '../../ui';
import styles from './EventBadge.module.css';

export type ProgressEvent =
  | {kind: 'level'; level: number; missing: number}
  | {kind: 'item'; itemId: string}
  | {kind: 'condition'; text: string}
  | {kind: 'swap'; name: string}
  | {kind: 'capture'; name: string}
  | {kind: 'keep'};

/** Frase curta da dica de cada selo. */
export function eventLabel(event: ProgressEvent): string {
  switch (event.kind) {
    case 'level':
      return event.missing > 0 ? `Evolui no Nv. ${event.level}, faltam ${event.missing}` : `Evolui no Nv. ${event.level}`;
    case 'item':
      return `Evolui com ${itemLabel(event.itemId)}`;
    case 'condition':
      return event.text;
    case 'swap':
      return `Troque pelo ${event.name} do PC`;
    case 'capture':
      return `Capture o ${event.name}`;
    default:
      return 'Mantém como está';
  }
}

/** Selo do próximo passo do membro: nível, item, condição, troca, captura ou "mantém". Todos do mesmo tamanho. */
export function EventBadge({event}: {event: ProgressEvent}) {
  const tooltip = eventLabel(event);
  return (
    <span className={styles.badge} data-kind={event.kind} role="img" aria-label={tooltip} data-tooltip={tooltip}>
      {event.kind === 'level' && (
        <>
          <ArrowUp weight="bold" aria-hidden="true" />
          <b>{event.level}</b>
        </>
      )}
      {event.kind === 'item' && <ItemIcon itemDexId={dexId(event.itemId)} className={styles.item} />}
      {event.kind === 'condition' && (
        <>
          <Info weight="fill" aria-hidden="true" />
          <span className={styles.text}>{event.text}</span>
        </>
      )}
      {event.kind === 'swap' && <ArrowsLeftRight weight="bold" aria-hidden="true" />}
      {event.kind === 'capture' && <PokeBallMark className={styles.ball} variant="filled" />}
      {event.kind === 'keep' && <CheckFat weight="fill" aria-hidden="true" />}
    </span>
  );
}
