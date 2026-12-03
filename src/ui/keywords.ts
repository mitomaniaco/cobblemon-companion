/**
 * Efeitos de golpe em texto: uma cor, um ícone e as consequências de cada efeito. Os textos e números
 * são os mesmos do protótipo aprovado; o tipo do efeito vem do campo `effects` dos textos do modpack.
 */

export type EffectKey =
  | 'brn'
  | 'par'
  | 'slp'
  | 'psn'
  | 'tox'
  | 'frz'
  | 'confusion'
  | 'flinch'
  | 'partiallytrapped'
  | 'leechseed'
  | 'prio'
  | 'crit'
  | 'drain'
  | 'up'
  | 'down'
  | 'sun'
  | 'rain'
  | 'wall'
  | 'status'
  | 'sure';

/** Nomes de ícone do Phosphor; o componente resolve para o ícone de verdade. */
export type KeywordIcon =
  | 'CaretDoubleDown'
  | 'CaretDoubleUp'
  | 'Crosshair'
  | 'Drop'
  | 'FastForward'
  | 'Fire'
  | 'HandPalm'
  | 'Heart'
  | 'Lightning'
  | 'LockSimple'
  | 'MoonStars'
  | 'Plant'
  | 'Shield'
  | 'ShieldCheck'
  | 'Skull'
  | 'Snowflake'
  | 'Spiral'
  | 'Sun'
  | 'Sword'
  | 'Target'
  | 'Timer';

export type EffectRow = {icon: KeywordIcon; value: string; text: string};

export type EffectDefinition = {
  label: string;
  icon: KeywordIcon;
  /** Token de cor da consequência (sempre um `--...` de `tokens.css`). */
  color: string;
  rows: EffectRow[];
};

export const EFFECTS: Record<EffectKey, EffectDefinition> = {
  brn: {
    label: 'Queimadura',
    icon: 'Fire',
    color: '--type-fire',
    rows: [
      {icon: 'Heart', value: '−1/16', text: 'do HP por turno'},
      {icon: 'Sword', value: '½', text: 'do dano físico dele'},
    ],
  },
  par: {
    label: 'Paralisia',
    icon: 'Lightning',
    color: '--type-electric',
    rows: [
      {icon: 'FastForward', value: '½', text: 'da velocidade'},
      {icon: 'HandPalm', value: '25%', text: 'de perder o turno'},
    ],
  },
  slp: {
    label: 'Sono',
    icon: 'MoonStars',
    color: '--type-flying',
    rows: [{icon: 'HandPalm', value: '1 a 3', text: 'turnos sem agir'}],
  },
  psn: {
    label: 'Veneno',
    icon: 'Skull',
    color: '--type-poison',
    rows: [{icon: 'Heart', value: '−1/8', text: 'do HP por turno'}],
  },
  tox: {
    label: 'Veneno grave',
    icon: 'Skull',
    color: '--type-poison',
    rows: [{icon: 'Heart', value: '−1/16', text: 'do HP, e aumenta a cada turno'}],
  },
  frz: {
    label: 'Congelamento',
    icon: 'Snowflake',
    color: '--type-ice',
    rows: [
      {icon: 'HandPalm', value: '', text: 'não age enquanto congelado'},
      {icon: 'Sun', value: '20%', text: 'de descongelar por turno'},
    ],
  },
  confusion: {
    label: 'Confusão',
    icon: 'Spiral',
    color: '--type-psychic',
    rows: [
      {icon: 'Target', value: '33%', text: 'de bater em si mesmo'},
      {icon: 'Timer', value: '1 a 4', text: 'turnos'},
    ],
  },
  flinch: {
    label: 'Recuo',
    icon: 'HandPalm',
    color: '--type-ground',
    rows: [{icon: 'HandPalm', value: '1', text: 'turno perdido, se você atacar antes'}],
  },
  partiallytrapped: {
    label: 'Preso',
    icon: 'LockSimple',
    color: '--type-ground',
    rows: [
      {icon: 'Heart', value: '−1/8', text: 'do HP por turno'},
      {icon: 'Timer', value: '4 a 5', text: 'turnos sem poder trocar'},
    ],
  },
  leechseed: {
    label: 'Semente',
    icon: 'Plant',
    color: '--type-grass',
    rows: [{icon: 'Heart', value: '−1/8', text: 'do HP dele por turno, e cura você'}],
  },
  prio: {
    label: 'Prioridade',
    icon: 'FastForward',
    color: '--type-electric',
    rows: [{icon: 'FastForward', value: '1º', text: 'a agir, mesmo mais lento'}],
  },
  crit: {
    label: 'Crítico',
    icon: 'Crosshair',
    color: '--color-accent-bright',
    rows: [{icon: 'Sword', value: '1,5×', text: 'de dano'}],
  },
  drain: {
    label: 'Dreno',
    icon: 'Heart',
    color: '--type-grass',
    rows: [{icon: 'Heart', value: '+50%', text: 'do dano volta como HP'}],
  },
  up: {
    label: 'Atributo sobe',
    icon: 'CaretDoubleUp',
    color: '--color-success',
    rows: [{icon: 'CaretDoubleUp', value: '1,5×', text: 'no primeiro aumento'}],
  },
  down: {
    label: 'Atributo cai',
    icon: 'CaretDoubleDown',
    color: '--color-error',
    rows: [{icon: 'CaretDoubleDown', value: '⅔', text: 'na primeira queda'}],
  },
  sun: {
    label: 'Sol forte',
    icon: 'Sun',
    color: '--type-fire',
    rows: [
      {icon: 'Fire', value: '1,5×', text: 'golpes de Fogo'},
      {icon: 'Drop', value: '½', text: 'golpes de Água'},
    ],
  },
  rain: {
    label: 'Chuva',
    icon: 'Drop',
    color: '--type-water',
    rows: [
      {icon: 'Drop', value: '1,5×', text: 'golpes de Água'},
      {icon: 'Fire', value: '½', text: 'golpes de Fogo'},
    ],
  },
  wall: {
    label: 'Barreira',
    icon: 'ShieldCheck',
    color: '--type-psychic',
    rows: [
      {icon: 'Shield', value: '½', text: 'do dano recebido'},
      {icon: 'Timer', value: '5', text: 'turnos'},
    ],
  },
  status: {
    label: 'Condição de status',
    icon: 'Skull',
    color: '--type-poison',
    rows: [
      {icon: 'Fire', value: '', text: 'queimadura'},
      {icon: 'Lightning', value: '', text: 'paralisia'},
      {icon: 'Skull', value: '', text: 'veneno'},
      {icon: 'MoonStars', value: '', text: 'sono'},
      {icon: 'Snowflake', value: '', text: 'congelamento'},
    ],
  },
  sure: {
    label: 'Nunca erra',
    icon: 'Target',
    color: '--color-success',
    rows: [{icon: 'Target', value: '100%', text: 'acerta sempre'}],
  },
};

type KeywordRule = {pattern: RegExp; effect: EffectKey};

/** Ordem do protótipo: o primeiro trecho de cada efeito é marcado e os demais ficam como texto. */
export const KEYWORD_RULES: KeywordRule[] = [
  {pattern: /confundi-lo|confusão|confundir o alvo|confundem o alvo/i, effect: 'confusion'},
  {pattern: /queimadura/i, effect: 'brn'},
  {pattern: /paralisia|paralisado/i, effect: 'par'},
  {pattern: /\bsono\b|dormir/i, effect: 'slp'},
  {pattern: /recuar/i, effect: 'flinch'},
  {pattern: /acertos? críticos?/i, effect: 'crit'},
  {pattern: /sempre acontece primeiro|acontece primeiro|atinge primeiro/i, effect: 'prio'},
  {pattern: /prende o alvo/i, effect: 'partiallytrapped'},
  {pattern: /metade do dano/i, effect: 'drain'},
  {pattern: /nunca erra/i, effect: 'sure'},
  {pattern: /condições de status|condição de status/i, effect: 'status'},
  {pattern: /luz solar intensa/i, effect: 'sun'},
  {pattern: /\bchuva\b/i, effect: 'rain'},
  {pattern: /rouba um pouco de PV/i, effect: 'leechseed'},
  {pattern: /reduzir o dano/i, effect: 'wall'},
  {
    pattern: /aument(?:a|ar|ando)\b[^.[]{0,30}?\b(?:Velocidade|Ataque(?: Especial)?|Defesa(?: Especial)?|Def\. Especial)/i,
    effect: 'up',
  },
  {
    pattern: /(?:reduz|diminui|diminuir)\b[^.[]{0,34}?\b(?:Velocidade|Ataque(?: Especial)?|Defesa(?: Especial)?|Def\. Especial|precisão)/i,
    effect: 'down',
  },
];

export type KeywordSegment = {text: string; effect: EffectKey | null};

type Mark = {start: number; end: number; effect: EffectKey};

/**
 * Marca no máximo a primeira ocorrência de cada efeito, sem sobrepor trechos. A concatenação dos
 * trechos é sempre o texto original, caractere por caractere.
 */
export function splitKeywords(text: string): KeywordSegment[] {
  const marks: Mark[] = [];
  for (const rule of KEYWORD_RULES) {
    if (marks.some((mark) => mark.effect === rule.effect)) continue;
    const pattern = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`);
    const match = pattern.exec(text);
    if (!match || match[0].length === 0) continue;
    const start = match.index;
    const end = start + match[0].length;
    if (marks.some((mark) => start < mark.end && end > mark.start)) continue;
    marks.push({start, end, effect: rule.effect});
  }
  marks.sort((a, b) => a.start - b.start);
  const segments: KeywordSegment[] = [];
  let position = 0;
  for (const mark of marks) {
    if (mark.start > position) segments.push({text: text.slice(position, mark.start), effect: null});
    segments.push({text: text.slice(mark.start, mark.end), effect: mark.effect});
    position = mark.end;
  }
  if (position < text.length) segments.push({text: text.slice(position), effect: null});
  return segments;
}

/** Subconjunto estrutural de `MoveEffect` que a dica lê; não depende do contrato da ponte. */
export type MoveEffectFact = {
  chance: number | null;
  status?: string;
  boosts?: Record<string, number>;
  selfBoosts?: Record<string, number>;
};

const boostValues = (effect: MoveEffectFact) => Object.values({...effect.boosts, ...effect.selfBoosts});

/** Chance do efeito no golpe; `null` quando o dado não existe. */
export function chanceForEffect(effects: ReadonlyArray<MoveEffectFact> | undefined, effect: EffectKey): number | null {
  if (!effects) return null;
  for (const entry of effects) {
    if (entry.status === effect) return entry.chance;
    if (effect === 'up' && boostValues(entry).some((value) => value > 0)) return entry.chance;
    if (effect === 'down' && boostValues(entry).some((value) => value < 0)) return entry.chance;
  }
  return null;
}
