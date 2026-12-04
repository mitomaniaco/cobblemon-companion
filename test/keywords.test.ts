import {describe, expect, it} from 'vitest';
import {chanceForEffect, splitKeywords} from '../src/ui/keywords';

const join = (text: string) =>
  splitKeywords(text)
    .map((segment) => segment.text)
    .join('');

/** Frases reais de `data/guide/texts.json`, uma por efeito. */
const REAL_SENTENCES: Array<{text: string; effect: string}> = [
  {text: 'Isso também pode fazer o alvo recuar.', effect: 'flinch'},
  {text: 'Este movimento sempre acontece primeiro.', effect: 'prio'},
  {text: 'Este ataque nunca erra.', effect: 'sure'},
  {text: 'Isso aumenta drasticamente sua Velocidade.', effect: 'up'},
  {text: 'Isso reduz a Velocidade do alvo.', effect: 'down'},
  {text: 'O alvo é exposto a um raio sinistro que causa confusão.', effect: 'confusion'},
  {text: 'O HP do usuário é restaurado em até metade do dano sofrido pelo alvo.', effect: 'drain'},
  {text: 'Isso também pode deixar o alvo paralisado.', effect: 'par'},
  {text: 'Isso pode deixar o alvo com uma condição de status.', effect: 'status'},
];

describe('splitKeywords', () => {
  it.each(REAL_SENTENCES)('marca "$effect" e remonta o texto', ({text, effect}) => {
    const segments = splitKeywords(text);
    expect(join(text)).toBe(text);
    expect(segments.filter((segment) => segment.effect === effect)).toHaveLength(1);
    expect(segments.find((segment) => segment.effect === effect)?.text.length).toBeGreaterThan(0);
  });

  it('marca no máximo a primeira ocorrência de cada efeito', () => {
    const segments = splitKeywords('Confunde o alvo. Também confunde quem atacar. Causa confusão.');
    expect(segments.filter((segment) => segment.effect === 'confusion')).toHaveLength(1);
    expect(segments.find((segment) => segment.effect === 'confusion')?.text).toBe('confusão');
  });

  it('nunca sobrepõe trechos e mantém o texto inteiro', () => {
    const text = 'Aumenta a Velocidade e diminui a Defesa, mas pode confundir o alvo.';
    const segments = splitKeywords(text);
    expect(join(text)).toBe(text);
    expect(segments.map((segment) => segment.effect)).toEqual(['up', null, 'down', null, 'confusion', null]);
  });

  it('texto sem efeito vira um único trecho neutro', () => {
    expect(splitKeywords('Causa dano.')).toEqual([{text: 'Causa dano.', effect: null}]);
  });
});

describe('chanceForEffect', () => {
  const effects = [
    {chance: 30, status: 'brn'},
    {chance: 20, boosts: {atk: 1}},
    {chance: 10, selfBoosts: {spe: -1}},
    {chance: null, status: 'par'},
  ];

  it('lê a condição, o aumento e a queda de atributo', () => {
    expect(chanceForEffect(effects, 'brn')).toBe(30);
    expect(chanceForEffect(effects, 'up')).toBe(20);
    expect(chanceForEffect(effects, 'down')).toBe(10);
  });

  it('sem o dado devolve null, nunca 0', () => {
    expect(chanceForEffect(undefined, 'brn')).toBeNull();
    expect(chanceForEffect(effects, 'slp')).toBeNull();
    expect(chanceForEffect(effects, 'par')).toBeNull();
  });
});
