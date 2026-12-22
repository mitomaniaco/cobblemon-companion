import type {EvolutionPlanRequest, OutlookMember, PlayerSnapshot} from '../../platform/api';

const MIN_LEVEL_CAP = 1;
const MAX_LEVEL_CAP = 100;

/** Campo vazio ou inválido = cap desconhecido: o alcance fica "não verificado" em vez de inventar um número. */
export function parseLevelCap(input: string): number | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isInteger(value) && value >= MIN_LEVEL_CAP && value <= MAX_LEVEL_CAP ? value : null;
}

export function isInvalidLevelCapInput(input: string): boolean {
  return input.trim() !== '' && parseLevelCap(input) === null;
}

/** Golpes úteis do membro: os equipados na perspectiva mais os golpes ideais, sem repetir. */
function usefulMoveIds(member: OutlookMember): string[] {
  return [...new Set(member.moves.flatMap((slot) => [slot.moveId, slot.ideal?.moveId ?? null]).filter((id): id is string => id !== null))];
}

/** Pedido de evoluções para os mesmos membros da perspectiva (a lista de 6 do PvE). */
export function buildEvolutionPlanRequest(
  snapshot: PlayerSnapshot,
  members: readonly OutlookMember[],
  levelCap: number | null,
  jobId?: string,
): EvolutionPlanRequest | null {
  if (members.length === 0) return null;
  return {
    sources: snapshot.sources.map(({kind, sha256}) => ({kind, sha256})),
    team: members.map((member) => ({uuid: member.uuid, usefulMoveIds: usefulMoveIds(member)})),
    levelCap,
    ...(jobId === undefined ? {} : {jobId}),
  };
}
