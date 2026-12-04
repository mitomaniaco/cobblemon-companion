import type {CSSProperties} from 'react';
import {typeIconPath} from './assets';
import styles from './TypeIcon.module.css';

export interface TypeIconProps {
  type: string;
  className?: string;
  /** Nome acessível do tipo (por exemplo "Fogo"). Sem ele o ícone é decorativo. */
  label?: string;
}

export function TypeIcon({type, className, label}: TypeIconProps) {
  const path = typeIconPath(type);
  if (path === null) return null;
  const style = {'--type-icon': `url("${path}")`} as CSSProperties;
  const classes = `${styles.icon}${className ? ` ${className}` : ''}`;
  if (label) {
    return <span className={classes} style={style} role="img" aria-label={label} />;
  }
  return <span className={classes} style={style} aria-hidden="true" />;
}
