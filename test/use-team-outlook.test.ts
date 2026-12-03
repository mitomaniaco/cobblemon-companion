import {describe, expect, it} from 'vitest';
import type {GuideResult, OutlookResult} from '../src/platform/api';
import {outlookMatchesGuide, teamOutlookKey} from '../src/features/guide/useTeamOutlook';

const outlook = (key: string | null, referenceLevel: number, phase: 'ready' | 'idle' = 'ready') => ({
  phase,
  result: {referenceLevel} as OutlookResult,
  requestId: 1,
  error: null,
  key,
  request: () => undefined,
  cancel: () => undefined,
});

const guide = (goal: GuideResult['goal'], referenceLevel: number) => ({goal, referenceLevel}) as GuideResult;

describe('useTeamOutlook', () => {
  it('distingue o alvo pelo objetivo e pelo teto de nível', () => {
    expect(teamOutlookKey({kind: 'pve'}, null)).toBe('pve||sem-cap');
    expect(teamOutlookKey({kind: 'trainer', trainerId: 'rct:brock'}, 24)).toBe('trainer|rct:brock|24');
  });

  it('recusa a perspectiva pedida para outro objetivo, mesmo com o nível batendo', () => {
    const trainer = outlook(teamOutlookKey({kind: 'trainer', trainerId: 'rct:brock'}, null), 24);
    expect(outlookMatchesGuide(trainer, guide({kind: 'pve'}, 24), null)).toBe(false);
  });

  it('recusa a perspectiva de outro nível de referência', () => {
    const pve = outlook(teamOutlookKey({kind: 'pve'}, null), 18);
    expect(outlookMatchesGuide(pve, guide({kind: 'pve'}, 24), null)).toBe(false);
  });

  it('aceita a perspectiva do mesmo objetivo e nível, e recusa enquanto monta', () => {
    const pve = outlook(teamOutlookKey({kind: 'pve'}, 24), 24);
    expect(outlookMatchesGuide(pve, guide({kind: 'pve'}, 24), 24)).toBe(true);
    expect(outlookMatchesGuide({...pve, phase: 'idle'}, guide({kind: 'pve'}, 24), 24)).toBe(false);
  });
});
