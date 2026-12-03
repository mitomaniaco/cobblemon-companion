import type {
  EvolutionPlanMemberResult,
  OutlookIdealMove,
  OutlookMember,
  OutlookResult,
  TrainingEvPlan,
  TrainingStatKey,
} from '../../platform/api';

const TICK_STEP = 5;
const MAX_TICKS = 8;
const PIN_GAP = 6;

export type TrailScale = {
  min: number;
  max: number;
  ticks: number[];
  /** Posição de 0 a 100 na trilha. */
  x(level: number): number;
};

/** Régua da trilha: múltiplo de 5 para baixo no menor nível, para cima no horizonte; marcas de 5 ou 10. */
export function trailScale(levels: readonly number[], horizon: number): TrailScale {
  const known = levels.filter((level) => Number.isSafeInteger(level));
  const lowest = known.length > 0 ? Math.min(...known) : horizon;
  const min = Math.max(1, Math.floor(Math.min(lowest, horizon) / TICK_STEP) * TICK_STEP);
  const max = Math.max(min + TICK_STEP, Math.ceil(Math.max(horizon, ...known) / TICK_STEP) * TICK_STEP);
  const byFive: number[] = [];
  for (let level = min; level <= max; level += TICK_STEP) byFive.push(level);
  const step = byFive.length > MAX_TICKS ? 10 : 5;
  const ticks = byFive.filter((level) => (level - min) % step === 0);
  return {
    min,
    max,
    ticks,
    x: (level) => ((Math.min(max, Math.max(min, level)) - min) / (max - min)) * 100,
  };
}

export type PinPlacement = {id: string; x: number; row: -1 | 0 | 1};
export type PinObstacle = {x: number; halfWidth: number};

/**
 * Distribui os pinos em até três alturas: dois pinos a menos de 6% um do outro nunca ficam na mesma linha.
 * Pino cuja coluna cruza a caixa de uma arte (por exemplo o anel do membro atual ou da evolução) sobe ou desce.
 */
export function placePins<T extends {id: string; x: number}>(
  pins: readonly T[],
  obstacles: readonly PinObstacle[] = [],
): Array<T & {row: -1 | 0 | 1}> {
  const placed: Array<T & {row: -1 | 0 | 1}> = [];
  const coversArt = (x: number) => obstacles.some((obstacle) => Math.abs(obstacle.x - x) < obstacle.halfWidth);
  for (const pin of [...pins].sort((left, right) => left.x - right.x)) {
    const rows = coversArt(pin.x) ? ([-1, 1] as const) : ([0, -1, 1] as const);
    const free = rows.find((row) => placed.every((other) => other.row !== row || Math.abs(other.x - pin.x) >= PIN_GAP));
    placed.push({...pin, row: free ?? rows[0] ?? 0});
  }
  return placed;
}

/** Até três pinos de golpe por membro: nível (no nível em que aprende) e evolução (ao lado da arte evoluída), os de maior média. */
export function memberPins(member: OutlookMember, scale: TrailScale): Array<{id: string; x: number; ideal: OutlookIdealMove}> {
  const ideals = member.moves
    .flatMap((slot) => (slot.ideal ? [slot.ideal] : []))
    .filter((ideal) => ideal.source !== 'sabe')
    .sort((left, right) => right.averagePercent - left.averagePercent)
    .slice(0, 3);
  return ideals.map((ideal) => ({
    id: `${member.uuid}-${ideal.moveId}`,
    x: scale.x(ideal.level ?? member.level),
    ideal,
  }));
}

export type GrowthMoveChange = {moveId: string; from: number | null; to: number | null; tone: 'early' | 'late' | 'plain'; note: string};

/** Junta as mudanças de nível da evolução com os golpes ideais de nível/evolução; a primeira origem vence. */
export function growthMoveChanges(evolution: EvolutionPlanMemberResult | undefined, member: OutlookMember | undefined): GrowthMoveChange[] {
  const rows = new Map<string, GrowthMoveChange>();
  for (const option of evolution?.options ?? []) {
    for (const change of option.moveChanges) {
      if (rows.has(change.moveId)) continue;
      rows.set(change.moveId, {
        moveId: change.moveId,
        from: change.levelWithoutEvolving,
        to: change.levelAfterEvolving,
        tone: change.kind === 'adiantado' ? 'early' : change.kind === 'atrasado' ? 'late' : 'plain',
        note: change.note,
      });
    }
  }
  for (const slot of member?.moves ?? []) {
    const ideal = slot.ideal;
    if (!ideal || ideal.source === 'sabe' || rows.has(ideal.moveId)) continue;
    rows.set(ideal.moveId, {
      moveId: ideal.moveId,
      from: null,
      to: ideal.level,
      tone: 'plain',
      note: ideal.level === null ? 'Já pode usar' : `Aprende no Nv. ${ideal.level}`,
    });
  }
  return [...rows.values()].slice(0, 3);
}

/** Os dois atributos recomendados viram botões; se um já está em 252, o outro fica selecionado. */
export function recommendedStats(evs: TrainingEvPlan | null): TrainingStatKey[] {
  if (evs === null) return [];
  return (Object.entries(evs.suggestedEvs) as Array<[TrainingStatKey, number]>)
    .filter(([, value]) => value >= 100)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 2)
    .map(([stat]) => stat);
}

export function selectedStat(evs: TrainingEvPlan | null, chosen: TrainingStatKey | null): TrainingStatKey | null {
  const recommended = recommendedStats(evs);
  if (chosen !== null && recommended.includes(chosen)) {
    if (evs !== null && evs.currentEvs[chosen] !== 252) return chosen;
  }
  const open = recommended.find((stat) => evs === null || evs.currentEvs[stat] !== 252);
  return open ?? chosen ?? recommended[0] ?? null;
}

/** Nome do horizonte de um membro, para "ao virar X" e o anel do próximo passo. */
export function horizonOf(result: OutlookResult, member: OutlookMember): {speciesId: string; formId: string; level: number} {
  return {
    speciesId: member.next.speciesId,
    formId: member.next.formId,
    level: result.horizonLevel,
  };
}
