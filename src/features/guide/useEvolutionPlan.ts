import type {CompanionApi, EvolutionPlanResult, GuideResult, OutlookResult, PlayerSnapshot} from '../../platform/api';
import {buildEvolutionPlanRequest} from './evolution-model';
import {useGuideJob, type GuideJobController} from './useGuideJob';

export type EvolutionPlanController = GuideJobController<EvolutionPlanResult>;

/** Evoluções dos membros da perspectiva, descartadas quando o guia muda. `levelCap` vem do campo da tela. */
export function useEvolutionPlan(
  api: () => CompanionApi,
  snapshot: PlayerSnapshot | null,
  guideResult: GuideResult | null,
  outlookResult: OutlookResult | null,
  levelCap: number | null,
): EvolutionPlanController {
  return useGuideJob({
    api,
    snapshot,
    guideResult,
    jobPrefix: 'evolution-plan',
    fallbackError: 'O plano de evoluções não foi montado.',
    buildRequest: (currentSnapshot, _guide, jobId) =>
      outlookResult === null ? null : buildEvolutionPlanRequest(currentSnapshot, outlookResult.members, levelCap, jobId),
    run: (companion, request) => companion.buildEvolutionPlan(request),
  });
}
