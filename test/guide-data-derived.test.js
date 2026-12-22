import {describe, expect, it} from 'vitest';
import {showdownMoveFacts} from '../scripts/lib/compat-catalog.mjs';
import {deriveEvYield, deriveMoveEffects} from '../scripts/lib/guide-data.mjs';

describe('deriveEvYield', () => {
  it('traduz as chaves do jogo e mantém só o que rende', () => {
    expect(
      deriveEvYield({
        evYield: {hp: 1, attack: 2, defence: 0, special_attack: 3, special_defence: null, speed: 1},
      }),
    ).toEqual({hp: 1, atk: 2, spa: 3, spe: 1});
  });

  it('sem evYield devolve objeto vazio, nunca zeros', () => {
    expect(deriveEvYield({})).toEqual({});
    expect(deriveEvYield(null)).toEqual({});
  });
});

describe('efeitos dos golpes', () => {
  const source = `
    var Moves = {
      ember: {
        name: 'Ember',
        secondary: {chance: 30, status: 'brn'},
      },
      growl: {
        name: 'Growl',
        target: 'allAdjacentFoes',
        boosts: {atk: -1},
      },
      agility: {
        name: 'Agility',
        target: 'self',
        boosts: {spe: 2},
      },
      dragondance: {
        name: 'Dragon Dance',
        self: {boosts: {atk: 1, spe: 1}},
      },
      gigadrain: {
        name: 'Giga Drain',
        drain: [1, 2],
      },
      slash: {
        name: 'Slash',
        critRatio: 2,
      },
      quickattack: {
        name: 'Quick Attack',
        priority: 1,
      },
      flinchmove: {
        name: 'Flinch Move',
        secondaries: [{chance: 10, volatileStatus: 'flinch'}],
      },
      callbackmove: {
        name: 'Callback Move',
        onHit(target) { target.boost({atk: 1}); },
        secondary: {chance: 50, status: 'par'},
      },
    };
  `;
  const facts = showdownMoveFacts(source, {
    extraKeys: ['status', 'volatileStatus', 'priority', 'critRatio'],
    literalKeys: ['secondary', 'secondaries', 'boosts', 'self', 'drain'],
  });
  const effectsOf = (id) => deriveMoveEffects(facts[id]);

  it('lê 30% de queimadura no secundário', () => {
    expect(effectsOf('ember')).toEqual([{chance: 30, status: 'brn'}]);
  });

  it('lê a queda de defesa em 100%', () => {
    expect(effectsOf('growl')).toEqual([{chance: 100, boosts: {atk: -1}}]);
  });

  it('lê o aumento próprio pelo alvo e pelo self', () => {
    expect(effectsOf('agility')).toEqual([{chance: 100, selfBoosts: {spe: 2}}]);
    expect(effectsOf('dragondance')).toEqual([{chance: 100, selfBoosts: {atk: 1, spe: 1}}]);
  });

  it('marca dreno, crítico elevado e prioridade', () => {
    expect(effectsOf('gigadrain')).toEqual([{chance: 100, status: 'drain'}]);
    expect(effectsOf('slash')).toEqual([{chance: null, status: 'crit'}]);
    expect(effectsOf('quickattack')).toEqual([{chance: null, status: 'prio'}]);
  });

  it('usa o primeiro de secondaries', () => {
    expect(effectsOf('flinchmove')).toEqual([{chance: 10, status: 'flinch'}]);
  });

  it('callback não é executado nem vira efeito; só o literal entra', () => {
    expect(facts.callbackmove.callbacks).toContain('onHit');
    expect(effectsOf('callbackmove')).toEqual([{chance: 50, status: 'par'}]);
  });

  it('golpe sem efeito fica sem lista', () => {
    expect(deriveMoveEffects({name: 'Tackle', boosts: null, self: null, secondary: null})).toEqual([]);
    expect(deriveMoveEffects({name: 'Callback', secondary: {}})).toEqual([]);
  });
});
