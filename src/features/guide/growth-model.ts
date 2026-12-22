import type {EvolutionPlanMemberResult, OutlookIdealMove, OutlookMember, TrainingEvPlan, TrainingStatKey} from '../../platform/api';

const TICK_STEP = 5;
const MAX_TICKS = 8;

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
  // Dois níveis de folga à esquerda: a arte do menor nível não encosta no nome.
  const min = Math.max(1, Math.floor((Math.min(lowest, horizon) - 2) / TICK_STEP) * TICK_STEP);
  const max = Math.max(min + TICK_STEP, Math.ceil(Math.max(horizon, ...known) / TICK_STEP) * TICK_STEP);
  const byFive: number[] = [];
  for (let level = Math.ceil(min / TICK_STEP) * TICK_STEP; level <= max; level += TICK_STEP) byFive.push(level);
  const step = byFive.length > MAX_TICKS ? 10 : 5;
  const ticks = byFive.filter((level) => level % step === 0);
  return {
    min,
    max,
    ticks,
    x: (level) => ((Math.min(max, Math.max(min, level)) - min) / (max - min)) * 100,
  };
}

export type PinObstacle = {x: number; halfWidth: number};

const TAG_HALF = 8.5;
const ICON_HALF = 1.1;
const PIN_PAD = 1.2;
const MAX_SLOTS = 3;

/**
 * Pinos sempre na linha do dono. O pino nasce no nível do golpe; se a coluna cruzar a caixa de uma arte,
 * vai para a direita da última arte, depois para o meio das duas e, sem espaço, vira só o ícone do tipo.
 * Dois pinos nunca ficam a menos de `PIN_PAD` um do outro.
 */
export function placePins<T extends {id: string; x: number}>(
  pins: readonly T[],
  obstacles: readonly PinObstacle[] = [],
): Array<T & {compact: boolean}> {
  const placed: Array<{x: number; half: number}> = [];
  const sortedObstacles = [...obstacles].sort((left, right) => left.x - right.x);
  const lastArt = sortedObstacles.at(-1);
  const firstArt = sortedObstacles[0];
  const fits = (x: number, half: number) =>
    x - half >= 0 &&
    x + half <= 100 &&
    sortedObstacles.every((obstacle) => Math.abs(obstacle.x - x) >= obstacle.halfWidth + half + PIN_PAD) &&
    placed.every((other) => Math.abs(other.x - x) >= other.half + half + PIN_PAD);
  const between = (half: number) => {
    if (firstArt === undefined || lastArt === undefined || firstArt === lastArt) return null;
    const gap = lastArt.x - firstArt.x;
    if (gap < 2 * (half + PIN_PAD)) return null;
    const x = (firstArt.x + lastArt.x) / 2;
    return fits(x, half) ? x : null;
  };
  const rightSlots = (half: number) => {
    if (lastArt === undefined) return [];
    const start = lastArt.x + lastArt.halfWidth + half + PIN_PAD;
    const step = 2 * half + PIN_PAD;
    return Array.from({length: MAX_SLOTS}, (_, index) => start + index * step).filter((x) => x + half <= 100 && fits(x, half));
  };
  const output: Array<T & {compact: boolean}> = [];
  for (const pin of [...pins].sort((left, right) => left.x - right.x)) {
    let x = pin.x;
    let half = TAG_HALF;
    let compact = false;
    let chosen = fits(x, half) ? x : null;
    if (chosen === null) chosen = rightSlots(half)[0] ?? null;
    if (chosen === null) chosen = between(half);
    if (chosen === null) {
      compact = true;
      half = ICON_HALF;
      const spots = Array.from({length: 99}, (_, index) => index + 1).filter((x) => fits(x, half));
      chosen = fits(pin.x, half)
        ? pin.x
        : (rightSlots(half)[0] ??
          between(half) ??
          spots.sort((left, right) => Math.abs(left - pin.x) - Math.abs(right - pin.x))[0] ??
          Math.min(100 - half, Math.max(half, pin.x)));
    }
    x = chosen;
    placed.push({x, half});
    output.push({...pin, x, compact});
  }
  return output;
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
