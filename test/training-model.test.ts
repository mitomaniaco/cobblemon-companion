import {describe, expect, it} from 'vitest';
import {buildTrainingPlanRequest} from '../src/features/guide/training-model';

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
    speciesId: 'cobblemon:gardevoir',
    formId: 'normal',
    level: 24,
    fromPc: false,
    wins: [],
    steps: [],
    next: {kind: 'mantém' as const, speciesId: 'cobblemon:gardevoir', formId: 'normal', level: 24, wins: 0, total: 0},
    stay: null,
    moves: [{moveId: 'cobblemon:psychic', averagePercent: 20, ideal: null}],
  },
];

describe('pedido de treino', () => {
  it('cap informado vai com origem informada; sem cap vai nulo e origem desconhecida (nunca presumido)', () => {
    expect(buildTrainingPlanRequest(snapshot, members, 15, 'job-1')).toEqual({
      sources: [
        {kind: 'party', sha256: 'a'.repeat(64)},
        {kind: 'pc', sha256: 'b'.repeat(64)},
      ],
      team: [{uuid: 'u1', usefulMoveIds: ['cobblemon:psychic']}],
      levelCap: 15,
      capOrigin: 'informado',
      jobId: 'job-1',
    });
    const unknown = buildTrainingPlanRequest(snapshot, members, null);
    expect(unknown).toMatchObject({levelCap: null, capOrigin: 'desconhecida'});
    expect(unknown).not.toHaveProperty('jobId');
  });

  it('não há pedido sem time', () => {
    expect(buildTrainingPlanRequest(snapshot, [], 15)).toBeNull();
  });
});
