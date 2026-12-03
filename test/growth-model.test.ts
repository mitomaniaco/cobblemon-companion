import {describe, expect, it} from 'vitest';
import type {EvolutionPlanMemberResult, OutlookMember, TrainingEvPlan} from '../src/platform/api';
import {growthMoveChanges, placePins, recommendedStats, selectedStat, trailScale} from '../src/features/guide/growth-model';

describe('trailScale', () => {
  it('arredonda para múltiplo de 5 e usa marcas de 5 em 5 em caminhos curtos', () => {
    const scale = trailScale([24, 26], 36);
    expect([scale.min, scale.max]).toEqual([20, 40]);
    expect(scale.ticks).toEqual([20, 25, 30, 35, 40]);
    expect(scale.x(20)).toBe(0);
    expect(scale.x(40)).toBe(100);
    expect(scale.x(30)).toBeCloseTo(50);
  });

  it('com mais de 8 marcas usa 10 em 10', () => {
    const scale = trailScale([10, 12, 15], 80);
    expect(scale.ticks).toEqual([10, 20, 30, 40, 50, 60, 70, 80]);
  });

  it('prende níveis fora da régua nas pontas', () => {
    const scale = trailScale([20], 30);
    expect(scale.x(1)).toBe(0);
    expect(scale.x(99)).toBe(100);
  });
});

describe('placePins', () => {
  it('separa pinos próximos em linhas diferentes e nunca sobrepõe', () => {
    const placed = placePins([
      {id: 'a', x: 10},
      {id: 'b', x: 12},
      {id: 'c', x: 13},
      {id: 'd', x: 40},
    ]);
    expect(placed.map((pin) => pin.id)).toEqual(['a', 'b', 'c', 'd']);
    for (let left = 0; left < placed.length; left += 1) {
      for (let right = left + 1; right < placed.length; right += 1) {
        const a = placed[left];
        const b = placed[right];
        if (Math.abs(a.x - b.x) < 6) expect(a.row).not.toBe(b.row);
      }
    }
  });
});

describe('placePins com artes', () => {
  it('pino na coluna de uma arte sobe ou desce e dois pinos não usam a mesma linha', () => {
    const placed = placePins(
      [
        {id: 'a', x: 48},
        {id: 'b', x: 51},
      ],
      [{x: 50, halfWidth: 5}],
    );
    expect(placed.every((pin) => pin.row !== 0)).toBe(true);
    expect(placed[0].row).not.toBe(placed[1].row);
  });
});

describe('growthMoveChanges', () => {
  const evolution = {
    uuid: 'a',
    speciesId: 'cobblemon:wingull',
    formId: 'normal',
    level: 24,
    status: 'evolui',
    blockedReason: null,
    options: [
      {
        toSpeciesId: 'cobblemon:pelipper',
        toFormId: 'normal',
        method: 'level_up',
        requirements: [],
        withinCap: true,
        reachText: 'Nv. 25',
        moveChanges: [
          {
            moveId: 'cobblemon:airslash',
            useful: true,
            kind: 'adiantado',
            levelWithoutEvolving: 30,
            levelAfterEvolving: 25,
            note: 'Aprende no Nv. 25 em vez do 30',
          },
        ],
      },
    ],
  } satisfies EvolutionPlanMemberResult;
  const member = {
    uuid: 'a',
    speciesId: 'cobblemon:wingull',
    formId: 'normal',
    level: 24,
    wins: [],
    steps: [],
    next: {kind: 'evolui', speciesId: 'cobblemon:pelipper', formId: 'normal', level: 25, wins: 1, total: 1},
    stay: null,
    moves: [
      {
        moveId: 'cobblemon:watergun',
        averagePercent: 20,
        ideal: {moveId: 'cobblemon:airslash', averagePercent: 50, gainPercent: 30, source: 'nível', level: 25},
      },
      {moveId: null, averagePercent: null, ideal: null},
      {moveId: null, averagePercent: null, ideal: null},
      {moveId: null, averagePercent: null, ideal: null},
    ],
  } satisfies OutlookMember;

  it('usa a mudança de nível da evolução e não duplica o golpe ideal', () => {
    const rows = growthMoveChanges(evolution, member);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({moveId: 'cobblemon:airslash', from: 30, to: 25, tone: 'early'});
  });

  it('sem evolução, o golpe ideal de nível vira uma linha simples', () => {
    const rows = growthMoveChanges(undefined, member);
    expect(rows).toEqual([{moveId: 'cobblemon:airslash', from: null, to: 25, tone: 'plain', note: 'Aprende no Nv. 25'}]);
  });
});

describe('atributo selecionado', () => {
  const evs = (
    current: Partial<Record<'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe', number>>,
    suggested: Partial<Record<'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe', number>>,
  ): TrainingEvPlan =>
    ({
      role: 'atacante-especial',
      status: 'sugerido',
      reason: '',
      currentEvs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...current},
      suggestedEvs: suggested,
      sources: [],
      stats: null,
    }) as TrainingEvPlan;

  it('recomenda os atributos com 100 ou mais', () => {
    expect(recommendedStats(evs({}, {spa: 252, spe: 252, hp: 6}))).toEqual(['spa', 'spe']);
  });

  it('pula o atributo já em 252 e mantém a escolha válida', () => {
    expect(selectedStat(evs({spa: 252}, {spa: 252, spe: 252}), 'spa')).toBe('spe');
    expect(selectedStat(evs({spa: 252}, {spa: 252, spe: 252}), 'spe')).toBe('spe');
  });

  it('EV desconhecido não inventa número: mantém o atributo escolhido', () => {
    expect(selectedStat(evs({spa: 120}, {spa: 252, spe: 252}), 'spa')).toBe('spa');
    expect(selectedStat(null, null)).toBeNull();
  });
});
