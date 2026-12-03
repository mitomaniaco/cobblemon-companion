import styles from './TypeMultiplier.module.css';

export type TypeMultiplierValue = 0 | 0.25 | 0.5 | 1 | 2 | 4;

export type TypeMultiplierView = {text: string; label: string; tone: 'good' | 'bad' | 'none'};

const VIEWS: Record<Exclude<TypeMultiplierValue, 1>, TypeMultiplierView> = {
  4: {text: '4×', label: 'super eficaz, 4 vezes', tone: 'good'},
  2: {text: '2×', label: 'super eficaz, 2 vezes', tone: 'good'},
  0.5: {text: '½×', label: 'pouco eficaz, metade do dano', tone: 'bad'},
  0.25: {text: '¼×', label: 'pouco eficaz, um quarto do dano', tone: 'bad'},
  0: {text: '0×', label: 'sem efeito', tone: 'none'},
};

/** O que o multiplicador mostra; `1` não aparece. */
export function typeMultiplierView(value: TypeMultiplierValue): TypeMultiplierView | null {
  return value === 1 ? null : VIEWS[value];
}

export interface TypeMultiplierProps {
  value: TypeMultiplierValue;
}

/** Multiplicador de tipo como nos jogos: verde para 2× e 4×, vermelho para frações, cinza para 0×. */
export function TypeMultiplier({value}: TypeMultiplierProps) {
  const view = typeMultiplierView(value);
  if (view === null) return null;
  return (
    <b className={styles.multiplier} data-tone={view.tone} role="img" aria-label={view.label}>
      {view.text}
    </b>
  );
}
