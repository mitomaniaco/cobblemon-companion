import type {CSSProperties} from 'react';
import {moveDisplay} from '../../domain/dex';
import {RichTip} from '../../ui/RichTip';
import {TypeIcon} from '../../ui/TypeIcon';
import {typeColorVar, typeInkVar, typeLabel} from '../../ui/types';
import styles from './MoveTip.module.css';
import {MoveCardTip} from './MoveTip';

/** Só o ícone do tipo, para quando a etiqueta inteira não cabe livre das artes na linha. */
export function MovePinIcon({moveId, focusable = true}: {moveId: string; focusable?: boolean}) {
  const display = moveDisplay(moveId);
  const style = {'--move-type': typeColorVar(display.type), '--move-ink': typeInkVar(display.type)} as CSSProperties;
  return (
    <RichTip
      className={styles.tagWrap}
      label={`${display.name}: ficha do golpe`}
      focusable={focusable}
      content={<MoveCardTip moveId={moveId} />}
    >
      <span className={styles.icon} style={style}>
        {display.type !== null ? <TypeIcon type={display.type} label={typeLabel(display.type)} /> : <span aria-hidden="true">?</span>}
      </span>
    </RichTip>
  );
}
