import type {CompanionApi, GuideResult, OutlookResult, PlayerSnapshot, TrainingPlanResult} from '../../platform/api';
import {buildTrainingPlanRequest} from './training-model';
import {useGuideJob, type GuideJobController} from './useGuideJob';

export type TrainingPlanController = GuideJobController<TrainingPlanResult>;

/** Treino dos membros da perspectiva até o level cap (`levelCap` nulo = não determinado). Descartado quando o guia muda. */
export function useTrainingPlan(
  api: () => CompanionApi,
  snapshot: PlayerSnapshot | null,
  guideResult: GuideResult | null,
  outlookResult: OutlookResult | null,
  levelCap: number | null,
): TrainingPlanController {
  return useGuideJob({
    api,
    snapshot,
    guideResult,
    jobPrefix: 'training-plan',
    fallbackError: 'O plano de treino não foi montado.',
    buildRequest: (currentSnapshot, _guide, jobId) =>
      outlookResult === null ? null : buildTrainingPlanRequest(currentSnapshot, outlookResult.members, levelCap, jobId),
    run: (companion, request) => companion.buildTrainingPlan(request),
  });
}
