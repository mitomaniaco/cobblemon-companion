import {describe, expect, it} from 'vitest';
import {buildEvolutionPlanRequest, isInvalidLevelCapInput, parseLevelCap} from '../src/features/guide/evolution-model';

const snapshot = {
  schemaVersion: 2 as const,
  capturedAt: '2026-01-01T00:00:00.000Z',
  worldName: 'synthetic',
  consistency: 'best-effort' as const,
  sources: [
    {kind: 'party' as const, sha256: 'a'.repeat(64), modifiedAt: '2026-01-01T00:00:00.000Z'},
    {kind: 'pc' as const, sha256: 'b'.repeat(64), modifiedAt: '2026-01-01T00:00:00.000Z'},
  ],
  individuals: [],
};

const members = [
  {
    uuid: 'u1',
    speciesId: 'cobblemon:donphan',
    formId: 'normal',
    level: 20,
    fromPc: false,
    wins: [],
    steps: [],
    next: {kind: 'mantém' as const, speciesId: 'cobblemon:donphan', formId: 'normal', level: 20, wins: 0, total: 0},
    stay: null,
    moves: [
      {moveId: 'cobblemon:rocktomb', averagePercent: 20, ideal: null},
      {moveId: 'cobblemon:bulldoze', averagePercent: 20, ideal: null},
      {
        moveId: null,
        averagePercent: null,
        ideal: {moveId: 'cobblemon:earthquake', averagePercent: 40, gainPercent: 100, source: 'nível' as const, level: 24},
      },
      {moveId: null, averagePercent: null, ideal: null},
    ],
  },
];

describe('level cap digitado', () => {
  it('aceita 1 a 100 inteiro e trata vazio como desconhecido', () => {
    expect(parseLevelCap('')).toBeNull();
    expect(parseLevelCap('21')).toBe(21);
    expect(parseLevelCap('100')).toBe(100);
    expect(parseLevelCap('0')).toBeNull();
    expect(parseLevelCap('101')).toBeNull();
    expect(parseLevelCap('2.5')).toBeNull();
  });

  it('só marca como inválido quando há texto que não vira cap', () => {
    expect(isInvalidLevelCapInput('')).toBe(false);
    expect(isInvalidLevelCapInput('15')).toBe(false);
    expect(isInvalidLevelCapInput('200')).toBe(true);
    expect(isInvalidLevelCapInput('x')).toBe(true);
  });
});

describe('pedido de evoluções', () => {
  it('manda como úteis os golpes equipados e os ideais, sem repetir', () => {
    const request = buildEvolutionPlanRequest(snapshot, members, 15, 'job-1');
    expect(request).toEqual({
      sources: [
        {kind: 'party', sha256: 'a'.repeat(64)},
        {kind: 'pc', sha256: 'b'.repeat(64)},
      ],
      team: [{uuid: 'u1', usefulMoveIds: ['cobblemon:rocktomb', 'cobblemon:bulldoze', 'cobblemon:earthquake']}],
      levelCap: 15,
      jobId: 'job-1',
    });
  });

  it('cap desconhecido vai como nulo e não há pedido sem time', () => {
    expect(buildEvolutionPlanRequest(snapshot, members, null)?.levelCap).toBeNull();
    expect(buildEvolutionPlanRequest(snapshot, [], 15)).toBeNull();
    expect(buildEvolutionPlanRequest(snapshot, members, null)).not.toHaveProperty('jobId');
  });
});
