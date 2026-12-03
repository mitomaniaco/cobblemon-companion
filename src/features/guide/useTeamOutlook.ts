import type {CompanionApi, GuideResult, OutlookRequest, OutlookResult, PlayerSnapshot} from '../../platform/api';
import {useGuideJob, type GuideJobController} from './useGuideJob';

export type TeamOutlookController = GuideJobController<OutlookResult>;

/**
 * Perspectiva da equipe do guia, descartada quando o guia muda. `levelCap` vem do campo da tela (nulo = sem cap).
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
    buildRequest: (currentSnapshot, guide, jobId): OutlookRequest => ({
      sources: currentSnapshot.sources.map(({kind, sha256}) => ({kind, sha256})),
      goal: guide.goal,
      levelCap,
      jobId,
    }),
    run: (companion, request) => companion.buildTeamOutlook(request),
  });
}
