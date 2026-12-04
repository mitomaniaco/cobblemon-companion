import {speciesDisplay} from '../../domain/dex';
import type {CapturePlanResult, EvolutionPlanResult, GuideResult, OutlookResult, TrainingPlanResult} from '../../platform/api';
import type {GuideTab, GuideToolStatus} from './guide-model';

const NO_RESULT = 'Monte o time primeiro';

type ToolStatusInput = {
  result: GuideResult | null;
  outlook: OutlookResult | null;
  evolutions: EvolutionPlanResult | null;
  training: TrainingPlanResult | null;
  captures: CapturePlanResult | null;
};

/** Até 3 artes de quem muda de forma no horizonte (o selo da aba no lugar do subtítulo). */
function evolvingArtwork(outlook: OutlookResult | null): Array<{speciesId: string; formId: string}> | undefined {
  const evolving = (outlook?.members ?? []).filter((member) => member.next.kind !== 'mantém').slice(0, 3);
  return evolving.length > 0 ? evolving.map((member) => ({speciesId: member.next.speciesId, formId: member.next.formId})) : undefined;
}

function growthStatus(
  outlook: OutlookResult | null,
  evolutions: EvolutionPlanResult | null,
  training: TrainingPlanResult | null,
): GuideToolStatus {
  const artwork = evolvingArtwork(outlook);
  const evolving = evolutions?.members.filter((member) => member.status === 'evolui').length ?? 0;
  const behind = training?.members.filter((member) => member.targetLevel !== null && member.level < member.targetLevel).length ?? 0;
  const pending = evolving + behind;
  return {
    subtitle: artwork ? '' : 'Evoluções, golpes e treino',
    ...(artwork ? {artwork} : {}),
    ...(pending > 0 ? {badge: {text: String(pending), tone: 'warn' as const}} : {}),
  };
}

function captureStatus(result: GuideResult | null, captures: CapturePlanResult | null): GuideToolStatus {
  const suggestions = captures === null ? [] : [...captures.growing, ...captures.ready].slice(0, 3);
  if (suggestions.length > 0) {
    return {subtitle: '', artwork: suggestions.map((suggestion) => ({speciesId: suggestion.speciesId, formId: 'normal'}))};
  }
  if (result === null) return {subtitle: 'Lacunas do time'};
  const gapIds = result.opponents
    .filter((opponent) =>
      result.team.every((member) => !member.matchups.some((matchup) => matchup.opponentId === opponent.id && matchup.outcome === 'vence')),
    )
    .map((opponent) => opponent.id);
  if (gapIds.length === 0) return {subtitle: 'Sem lacunas no time', badge: {text: '0', tone: 'ok'}};
  const first = result.opponents.find((opponent) => opponent.id === gapIds[0]);
  const name = first ? speciesDisplay(first.speciesId, 'normal').name : 'o adversário';
  return {
    subtitle: `Contra ${name}${gapIds.length > 1 ? ` e mais ${gapIds.length - 1}` : ''}`,
    badge: {text: String(gapIds.length), tone: 'warn'},
  };
}

/** Subtítulo, selo e bloqueio de cada ferramenta do dock, derivados do guia e dos planos já calculados. */
export function guideToolStatuses({result, outlook, evolutions, training, captures}: ToolStatusInput): Record<GuideTab, GuideToolStatus> {
  const blocked = result === null ? NO_RESULT : undefined;
  const pve = result !== null && result.goal.kind !== 'trainer';
  return {
    team: {subtitle: 'Colunas do cartão', artwork: evolvingArtwork(outlook)},
    moves: {
      subtitle: pve ? 'Só contra treinador' : 'Dano contra cada adversário',
      disabledReason: blocked ?? (pve ? 'O dano por golpe é mostrado contra um líder ou treinador.' : undefined),
    },
    battle: {
      subtitle: pve ? 'Só contra treinador' : 'Simulação',
      disabledReason: blocked ?? (pve ? 'O plano de batalha é calculado contra um líder ou treinador.' : undefined),
    },
    growth: {...growthStatus(outlook, evolutions, training), disabledReason: blocked},
    captures: {...captureStatus(result, captures), disabledReason: blocked},
  };
}
