import type {CSSProperties} from 'react';
import {
  Cactus,
  Cloud,
  Diamond,
  Drop,
  Flower,
  GlobeHemisphereWest,
  Grains,
  Island,
  Mountains,
  Plant,
  Tree,
  TreeEvergreen,
  TreePalm,
  Waves,
} from '@phosphor-icons/react';
import type {Icon} from '@phosphor-icons/react';
import {biomeInfo, type BiomeIconName} from './biomes';
import styles from './BiomeIcon.module.css';

const ICONS: Record<BiomeIconName, Icon> = {
  Cactus,
  Cloud,
  Diamond,
  Drop,
  Flower,
  GlobeHemisphereWest,
  Grains,
  Island,
  Mountains,
  Plant,
  Tree,
  TreeEvergreen,
  TreePalm,
  Waves,
};

export interface BiomeIconProps {
  /** Id da tag do bioma (`#cobblemon:is_ocean`, `cobblemon:nether/is_mountain`…). */
  id: string;
  /** Texto que veio do motor; usado quando a tag não está na tabela. */
  text?: string;
  variant?: 'label' | 'icon';
}

/** Ícone e rótulo curto do bioma; tag desconhecida mantém o texto do motor com o ícone de planta. */
export function BiomeIcon({id, text, variant = 'label'}: BiomeIconProps) {
  const info = biomeInfo(id);
  const IconComponent = ICONS[info.icon];
  const known = info.label !== null;
  const spoken = info.label ?? text ?? 'Bioma';
  const iconOnly = variant === 'icon';
  return (
    <span
      className={styles.biome}
      data-variant={!known || !iconOnly ? 'label' : 'icon'}
      style={{'--biome': info.color} as CSSProperties}
      data-tooltip={spoken}
    >
      <IconComponent weight="fill" aria-hidden="true" />
      {!iconOnly && <span>{info.short ?? text}</span>}
      {iconOnly && <span className={styles.visuallyHidden}>{spoken}</span>}
    </span>
  );
}
