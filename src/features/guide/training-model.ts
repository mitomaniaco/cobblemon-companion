import type {OutlookMember, PlayerSnapshot, TrainingPlanRequest} from '../../platform/api';

/** Golpes úteis do membro: os equipados na perspectiva mais os golpes ideais, sem repetir. */
function usefulMoveIds(member: OutlookMember): string[] {
  return [...new Set(member.moves.flatMap((slot) => [slot.moveId, slot.ideal?.moveId ?? null]).filter((id): id is string => id !== null))];
}

/** Pedido de treino para os mesmos membros da perspectiva (a lista de 6 do PvE). */
export function buildTrainingPlanRequest(
  snapshot: PlayerSnapshot,
  members: readonly OutlookMember[],
  levelCap: number | null,
  jobId?: string,
): TrainingPlanRequest | null {
  if (members.length === 0) return null;
  return {
    sources: snapshot.sources.map(({kind, sha256}) => ({kind, sha256})),
    team: members.map((member) => ({uuid: member.uuid, usefulMoveIds: usefulMoveIds(member)})),
    levelCap,
    capOrigin: levelCap === null ? 'desconhecida' : 'informado',
    ...(jobId === undefined ? {} : {jobId}),
  };
}
