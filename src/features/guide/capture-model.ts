import type {
  CapturePlanRequest,
  CaptureRequirement,
  CaptureSpawn,
  CaptureSuggestion,
  GuideResult,
  PlayerSnapshot,
} from '../../platform/api';

/** Pedido de capturas para o objetivo atual; o motor decide sozinho o que está ao alcance da party. */
export function buildCapturePlanRequest(
  snapshot: PlayerSnapshot,
  guide: Pick<GuideResult, 'goal'>,
  levelCap: number | null,
  pikaStar: CapturePlanRequest['pikaStar'],
  jobId?: string,
): CapturePlanRequest {
  return {
    sources: snapshot.sources.map(({kind, sha256}) => ({kind, sha256})),
    goal: guide.goal,
    levelCap,
    pikaStar,
    ...(jobId === undefined ? {} : {jobId}),
  };
}

export function captureCatchableLabel(catchable: CaptureSuggestion['catchable']): string {
  if (catchable === 'liberada') return 'Captura liberada';
  if (catchable === 'depende-do-nível') return 'Depende do nível';
  if (catchable === 'bloqueada') return 'Captura bloqueada';
  return 'Não verificado';
}

const BUCKET_LABEL: Record<CaptureSpawn['bucket'], string> = {
  common: 'Comum',
  uncommon: 'Incomum',
  rare: 'Raro',
  'ultra-rare': 'Muito raro',
};

export function captureBucketLabel(bucket: CaptureSpawn['bucket']): string {
  return BUCKET_LABEL[bucket];
}

export function captureLevelRangeLabel(spawn: Pick<CaptureSpawn, 'levelMin' | 'levelMax'>): string {
  return spawn.levelMin === spawn.levelMax ? `Nv. ${spawn.levelMin}` : `Nv. ${spawn.levelMin}–${spawn.levelMax}`;
}

export type CaptureStatusTone = 'ok' | 'warn' | 'muted';

/** Cor do estado de um requisito: verde cumprido, âmbar pendente, neutro quando o app não verificou. */
export function captureRequirementTone(status: CaptureRequirement['status']): CaptureStatusTone {
  return status === 'cumprido' ? 'ok' : status === 'pendente' ? 'warn' : 'muted';
}

const capitalize = (text: string) => (text === '' ? text : text[0].toUpperCase() + text.slice(1));

/** Requisito em português de jogador: sem id técnico, só o teto de nível quando houver. */
export function captureRequirementLabel(requirement: Pick<CaptureRequirement, 'kind' | 'text'>): string {
  if (requirement.kind === 'pika-star') {
    const regions = /Pika Star de (.+?)(?: \(|$)/.exec(requirement.text)?.[1];
    return regions === undefined ? 'Pika Star' : `Pika Star de ${regions.split(' ou ').map(capitalize).join(' ou ')}`;
  }
  const limit = /até o nível (\d+)/.exec(requirement.text)?.[1];
  return limit === undefined ? capitalize(requirement.text) : `Pode capturar até o Nv. ${limit}`;
}

/** Texto curto do estado de um requisito. */
export function captureRequirementStatusLabel(status: CaptureRequirement['status']): string {
  return status === 'cumprido' ? 'liberado' : status === 'pendente' ? 'pendente' : 'não verificado';
}

const BUCKET_ORDER: CaptureSpawn['bucket'][] = ['common', 'uncommon', 'rare', 'ultra-rare'];

export type CaptureSpawnSummary = {
  levelMin: number;
  levelMax: number;
  /** A raridade mais comum entre os spawns conhecidos (é a que mais vale para quem procura). */
  bucket: CaptureSpawn['bucket'];
  biomes: string[];
  /** Clima, horário e demais condições dos spawns, sem repetir. */
  conditions: string[];
};

/** Junta os spawns conhecidos de uma sugestão em uma linha de informações; `null` sem spawn. */
export function captureSpawnSummary(spawns: CaptureSpawn[]): CaptureSpawnSummary | null {
  if (spawns.length === 0) return null;
  const unique = (lists: string[][]) => [...new Set(lists.flat())];
  return {
    levelMin: Math.min(...spawns.map((spawn) => spawn.levelMin)),
    levelMax: Math.max(...spawns.map((spawn) => spawn.levelMax)),
    bucket: BUCKET_ORDER[Math.min(...spawns.map((spawn) => BUCKET_ORDER.indexOf(spawn.bucket)))],
    biomes: unique(spawns.map((spawn) => spawn.biomes)),
    conditions: unique(spawns.map((spawn) => spawn.conditions)),
  };
}
