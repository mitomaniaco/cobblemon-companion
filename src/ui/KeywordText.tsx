import type {CSSProperties} from 'react';
import {useMemo} from 'react';
import type {Icon} from '@phosphor-icons/react';
import {
  CaretDoubleDown,
  CaretDoubleUp,
  Crosshair,
  Drop,
  FastForward,
  Fire,
  HandPalm,
  Heart,
  Lightning,
  LockSimple,
  MoonStars,
  Plant,
  Shield,
  ShieldCheck,
  Skull,
  Snowflake,
  Spiral,
  Sun,
  Sword,
  Target,
  Timer,
} from '@phosphor-icons/react';
import styles from './KeywordText.module.css';
import {chanceForEffect, EFFECTS, type EffectKey, type KeywordIcon, type MoveEffectFact, splitKeywords} from './keywords';
import {RichTip} from './RichTip';

const ICONS: Record<KeywordIcon, Icon> = {
  CaretDoubleDown,
  CaretDoubleUp,
  Crosshair,
  Drop,
  FastForward,
  Fire,
  HandPalm,
  Heart,
  Lightning,
  LockSimple,
  MoonStars,
  Plant,
  Shield,
  ShieldCheck,
  Skull,
  Snowflake,
  Spiral,
  Sun,
  Sword,
  Target,
  Timer,
};

function EffectTip({effect, chance}: {effect: EffectKey; chance: number | null}) {
  const definition = EFFECTS[effect];
  const HeadIcon = ICONS[definition.icon];
  return (
    <div className={styles.tip} style={{'--kw': `var(${definition.color})`} as CSSProperties}>
      <div className={styles.tipHead}>
        <span className={styles.tipIcon} aria-hidden="true">
          <HeadIcon weight="fill" />
        </span>
        <b>{definition.label}</b>
        {chance !== null && chance < 100 && <em>{chance}% de chance</em>}
      </div>
      <ul className={styles.rows}>
        {definition.rows.map((row) => {
          const RowIcon = ICONS[row.icon];
          return (
            <li key={`${row.icon}-${row.value}-${row.text}`}>
              <RowIcon weight="bold" aria-hidden="true" />
              {row.value && <b>{row.value}</b>}
              <span>{row.text}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface KeywordTextProps {
  text: string;
  /** Efeitos do golpe (campo `effects` dos textos do modpack); sem eles a dica não mostra chance. */
  effects?: ReadonlyArray<MoveEffectFact>;
}

/**
 * Descrição com as palavras-chave do efeito sublinhadas: cada trecho abre a dica com o nome do efeito,
 * a chance no golpe e as consequências. O restante do texto fica como veio.
 */
export function KeywordText({text, effects}: KeywordTextProps) {
  const segments = useMemo(() => splitKeywords(text), [text]);
  return (
    <>
      {segments.map((segment, index) =>
        segment.effect === null ? (
          segment.text
        ) : (
          <RichTip
            // biome-ignore lint/suspicious/noArrayIndexKey: os trechos são posicionais e o texto é a identidade.
            key={`${index}-${segment.effect}`}
            className={styles.keyword}
            style={{'--kw': `var(${EFFECTS[segment.effect].color})`} as CSSProperties}
            label={`${EFFECTS[segment.effect].label}: consequências`}
            content={<EffectTip effect={segment.effect} chance={chanceForEffect(effects, segment.effect)} />}
          >
            {segment.text}
          </RichTip>
        ),
      )}
    </>
  );
}
