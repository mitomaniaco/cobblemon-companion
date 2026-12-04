import type {CSSProperties} from 'react';
import {moveDisplay} from '../../domain/dex';
import {movePowerLabel} from '../../domain/move-power';
import {typeColorVar, typeInkVar} from '../../ui';
import {KeywordText} from '../../ui/KeywordText';
import {MoveChip} from '../../ui/MoveChip';
import {MoveMeta} from '../../ui/MoveMeta';
import {RichTip} from '../../ui/RichTip';
import {TypeIcon} from '../../ui/TypeIcon';
import {typeLabel} from '../../ui/types';
import styles from './MoveTip.module.css';
import {moveText} from './texts';

/** Card completo do golpe: a mesma linha do app e a descrição com as palavras-chave. */
export function MoveCardTip({moveId}: {moveId: string}) {
  const display = moveDisplay(moveId);
  const text = moveText(moveId);
  return (
    <div className={styles.card}>
      <MoveChip
        name={display.name}
        type={display.type}
        category={display.category}
        power={movePowerLabel(moveId, display.power)}
        variant="tile"
      >
        <MoveMeta pp={text.pp} ppUps={null} accuracy={text.accuracy} />
      </MoveChip>
      {text.description !== null && (
        <p className={styles.description}>
          <KeywordText text={text.description} effects={text.effects} />
        </p>
      )}
    </div>
  );
}

export interface MoveTagProps {
  moveId: string;
  /** `false` quando a etiqueta está dentro de um botão (o foco já é do botão). */
  focusable?: boolean;
}

/** Etiqueta curta de golpe (ícone do tipo + nome) com o card completo na dica, no mouse e no teclado. */
export function MoveTag({moveId, focusable = true}: MoveTagProps) {
  const display = moveDisplay(moveId);
  const style = {'--move-type': typeColorVar(display.type), '--move-ink': typeInkVar(display.type)} as CSSProperties;
  return (
    <RichTip
      className={styles.tagWrap}
      label={`${display.name}: ficha do golpe`}
      focusable={focusable}
      content={<MoveCardTip moveId={moveId} />}
    >
      <span className={styles.tag} style={style}>
        {display.type !== null && (
          <span className={styles.icon}>
            <TypeIcon type={display.type} label={typeLabel(display.type)} />
          </span>
        )}
        <span className={styles.name}>{display.name}</span>
      </span>
    </RichTip>
  );
}
