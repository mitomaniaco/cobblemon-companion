export type TypeGridKind = 'defense' | 'attack';
export type TypeGridTone = 'good' | 'bad' | 'neutral';

/**
 * Cor da célula da grade de tipos. Em "Recebe", sofrer 2×/4× é ruim e ½×/¼×/0× é bom; em "Causa", o contrário.
 * 1× fica neutro.
 */
export function typeGridTone(kind: TypeGridKind, factor: number): TypeGridTone {
  if (factor === 1) return 'neutral';
  const bad = kind === 'defense' ? factor > 1 : factor < 1;
  return bad ? 'bad' : 'good';
}
