import type {CompanionApi, GuideGoal, GuideResult, OutlookRequest, OutlookResult, PlayerSnapshot} from '../../platform/api';
import {useGuideJob, type GuideJobController} from './useGuideJob';

export type TeamOutlookController = GuideJobController<OutlookResult>;

/** Identidade do alvo da perspectiva: objetivo, treinador e nível limite. */
export function teamOutlookKey(goal: GuideGoal, levelCap: number | null): string {
  const trainer = goal.kind === 'trainer' ? goal.trainerId : '';
  return `${goal.kind}|${trainer}|${levelCap ?? 'sem-cap'}`;
}

/**
 * A perspectiva só vale para o resultado do guia que a pediu: mesmo objetivo, mesmo cap e mesmo nível de referência.
 * Enquanto não bater, a tela mostra esqueleto em vez da conta de outro alvo.
 */
export function outlookMatchesGuide(outlook: TeamOutlookController, guide: GuideResult, levelCap: number | null): boolean {
  if (outlook.phase !== 'ready' || outlook.result === null) return false;
  return outlook.key === teamOutlookKey(guide.goal, levelCap) && outlook.result.referenceLevel === guide.referenceLevel;
}

/**
 * Perspectiva da equipe do guia, descartada quando o guia muda. `levelCap` vem do campo da tela (nulo = sem cap).
 * O resultado guarda a chave do alvo para a tela nunca mostrar a conta de outro objetivo.
 */
export function useTeamOutlook(
  api: () => CompanionApi,
  snapshot: PlayerSnapshot | null,
  guideResult: GuideResult | null,
  levelCap: number | null,
): TeamOutlookController {
  return useGuideJob({
    api,
    snapshot,
    guideResult,
    jobPrefix: 'team-outlook',
    fallbackError: 'A perspectiva da equipe não foi calculada.',
    requestKey: (_snapshot, guide) => teamOutlookKey(guide.goal, levelCap),
    buildRequest: (currentSnapshot, guide, jobId): OutlookRequest => ({
      sources: currentSnapshot.sources.map(({kind, sha256}) => ({kind, sha256})),
      goal: guide.goal,
      levelCap,
      jobId,
    }),
    run: (companion, request) => companion.buildTeamOutlook(request),
  });
}
