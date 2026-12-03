import {heldItemCatalogName} from '../../domain/catalog-labels';
import {titleCaseId} from '../../domain/dex';
import {typeEffectiveness} from '../../domain/type-chart';
import type {
  PackCatalogSummary,
  PlayerIndividual,
  PlayerSnapshot,
  PlayerStat,
  RealDamageRequest,
  RealDamageResult,
} from '../../platform/api';
import {getActivePackCatalog, getActivePackTexts, getActivePackVersion} from '../../platform/pack-store';

export type DamageTargetDraft = {
  speciesId: string;
  level: string;
  nature: string;
  ability: string;
  ivs: Record<PlayerStat, string>;
  evs: Record<PlayerStat, string>;
};

export type DamageConfirmationKey = keyof RealDamageRequest['assumptions'];
export type DamageConfirmations = Record<DamageConfirmationKey, boolean>;

export type DamageWorkspaceIdentity = {
  individualUuid: string | null;
  revision: number | string;
};

export type DamageSlotResult = {slotIndex: number; result: RealDamageResult};

export type DamagePlannerState = {
  identity: DamageWorkspaceIdentity;
  currentSlotIndex: number;
  candidateMoveId: string;
  target: DamageTargetDraft;
  confirmations: DamageConfirmations;
  phase: 'idle' | 'calculating' | 'result' | 'error';
  result: RealDamageResult | null;
  /** Dano dos quatro golpes equipados, na ordem dos slots; o slot em foco repete `result`. */
  batch: DamageSlotResult[];
  error: string | null;
  activeRequestId: number | null;
};

export type DamagePlannerAction =
  | {type: 'identity-changed'; identity: DamageWorkspaceIdentity}
  | {type: 'candidate-selected'; identity: DamageWorkspaceIdentity; candidateMoveId: string}
  | {type: 'slot-selected'; identity: DamageWorkspaceIdentity; slotIndex: number}
  | {type: 'training-applied'; identity: DamageWorkspaceIdentity; training: DamageTrainingOption}
  | {type: 'target-updated'; identity: DamageWorkspaceIdentity; patch: Partial<DamageTargetDraft>}
  | {type: 'stat-updated'; identity: DamageWorkspaceIdentity; group: 'ivs' | 'evs'; stat: PlayerStat; value: string}
  | {type: 'confirmation-updated'; identity: DamageWorkspaceIdentity; key: DamageConfirmationKey; checked: boolean}
  | {type: 'calculation-started'; identity: DamageWorkspaceIdentity; requestId: number}
  | {
      type: 'calculation-succeeded';
      identity: DamageWorkspaceIdentity;
      requestId: number;
      result: RealDamageResult;
      batch?: DamageSlotResult[];
    }
  | {type: 'calculation-failed'; identity: DamageWorkspaceIdentity; requestId: number; error: string}
  | {type: 'calculation-invalidated'; identity: DamageWorkspaceIdentity};

export const DAMAGE_STATS: readonly PlayerStat[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

export const DAMAGE_STAT_LABELS: Record<PlayerStat, string> = {
  hp: 'HP',
  atk: 'Ataque',
  def: 'Defesa',
  spa: 'Ataque especial',
  spd: 'Defesa especial',
  spe: 'Velocidade',
};

export type DamageTrainingOption = 'fraco' | 'comum' | 'perfeito';

export const DAMAGE_TRAINING_OPTIONS: ReadonlyArray<{key: DamageTrainingOption; label: string}> = [
  {key: 'fraco', label: 'Fraco'},
  {key: 'comum', label: 'Comum'},
  {key: 'perfeito', label: 'Perfeito'},
];

const TRAINING_IV: Record<DamageTrainingOption, string> = {fraco: '0', comum: '15', perfeito: '31'};

/** Preenche só IV e EV do alvo: Fraco 0/0, Comum 15/0, Perfeito 31/0, como no cartão de treino. */
export function damageTrainingStats(option: DamageTrainingOption): Pick<DamageTargetDraft, 'ivs' | 'evs'> {
  const iv = TRAINING_IV[option];
  return {
    ivs: Object.fromEntries(DAMAGE_STATS.map((stat) => [stat, iv])) as Record<PlayerStat, string>,
    evs: Object.fromEntries(DAMAGE_STATS.map((stat) => [stat, '0'])) as Record<PlayerStat, string>,
  };
}

/** Qual opção de treino bate exatamente com os IVs/EVs digitados; `null` quando o alvo foi ajustado à mão. */
export function damageTrainingFrom(target: DamageTargetDraft): DamageTrainingOption | null {
  return (
    DAMAGE_TRAINING_OPTIONS.find(({key}) => {
      const profile = damageTrainingStats(key);
      return DAMAGE_STATS.every((stat) => target.ivs[stat] === profile.ivs[stat] && target.evs[stat] === profile.evs[stat]);
    })?.key ?? null
  );
}

export type DamageEfficacyTone = 'super' | 'resisted' | 'immune' | 'neutral' | 'status';

/** Eficácia do golpe contra os tipos do alvo; golpe de status nunca entra na tabela de tipos. */
export function damageEfficacy(
  type: string | null,
  category: string | null,
  targetTypes: readonly string[],
): {factor: number; label: string; tone: DamageEfficacyTone} {
  if (type === null || category === 'Status') return {factor: 1, label: 'Golpe de status', tone: 'status'};
  const factor = targetTypes.reduce((value, defend) => value * typeEffectiveness(type, defend), 1);
  if (factor === 0) return {factor: 0, label: 'Sem efeito', tone: 'immune'};
  if (factor > 1) return {factor, label: 'Super eficaz', tone: 'super'};
  if (factor < 1) return {factor, label: 'Pouco eficaz', tone: 'resisted'};
  return {factor: 1, label: 'Normal', tone: 'neutral'};
}

/** Faixa de dano em % do HP do alvo, arredondada e limitada a 100%. */
export function damagePercentRange(min: number, max: number, targetHP: number): {minPercent: number; maxPercent: number; text: string} {
  const percent = (value: number) => (targetHP > 0 ? Math.max(0, Math.min(100, Math.round((value / targetHP) * 100))) : 0);
  const minPercent = percent(min);
  const maxPercent = Math.max(minPercent, percent(max));
  return {minPercent, maxPercent, text: `${minPercent}–${maxPercent}%`};
}

/** Precisão do golpe nos textos do modpack ativo; `null` = o golpe nunca erra ou o dado não veio. */
export function damageMoveAccuracy(moveId: string): number | null {
  return getActivePackTexts().moves[moveId]?.accuracy ?? null;
}

export const DAMAGE_CONFIRMATION_KEYS = [
  'rulesetMatchesActiveWorld',
  'actorBaselineConfirmed',
  'actorFullHpConfirmed',
  'targetBaselineConfirmed',
  'fieldBaselineConfirmed',
] as const satisfies readonly DamageConfirmationKey[];

const STATIC_CONFIRMATION_COPY: Record<Exclude<DamageConfirmationKey, 'rulesetMatchesActiveWorld'>, {label: string; detail?: string}> = {
  actorBaselineConfirmed: {
    label: 'Meu Pokémon sem status',
  },
  actorFullHpConfirmed: {
    label: 'Meu Pokémon com HP cheio',
  },
  targetBaselineConfirmed: {label: 'Alvo normal, sem item nem status, com HP cheio'},
  fieldBaselineConfirmed: {
    label: 'Campo neutro',
  },
};

/**
 * `heldItem: null` no snapshot v2 é desconhecido, não prova ausência de item. Nesse caso a confirmação do ator
 * também exige que a pessoa ateste que o Pokémon está sem item; com item registrado, ele entra no cálculo.
 */
export function damageConfirmationCopy(key: DamageConfirmationKey, heldItem: string | null): {label: string; detail?: string} {
  if (key === 'rulesetMatchesActiveWorld') {
    const {cobblemonVersion} = getActivePackCatalog().ruleset;
    return {label: `Meu mundo usa Cobblemon ${cobblemonVersion}`};
  }
  if (key !== 'actorBaselineConfirmed') return STATIC_CONFIRMATION_COPY[key];
  return heldItem === null
    ? {
        label: 'Meu Pokémon sem status nem item',
        detail: 'O save não registra o item. Confirme que ele não segura nenhum item.',
      }
    : {label: STATIC_CONFIRMATION_COPY[key].label, detail: 'O item registrado no save entra no cálculo.'};
}

let cachedOptionsVersion = -1;
let cachedSpeciesOptions: Array<{id: string; name: string}> = [];
let cachedNatureOptions: Array<{id: string; name: string}> = [];

function ensureOptionCaches(): void {
  const version = getActivePackVersion();
  if (cachedOptionsVersion === version) return;
  const catalog = getActivePackCatalog();
  cachedSpeciesOptions = Object.entries(catalog.species)
    .filter(([, species]) => species.abilities.some((abilityId) => Boolean(catalog.abilities[abilityId])))
    .map(([id, species]) => ({id, name: species.name}))
    .sort((left, right) => left.name.localeCompare(right.name));
  cachedNatureOptions = Object.entries(catalog.natures)
    .filter(([id]) => !id.includes(':'))
    .map(([id, name]) => ({id: `cobblemon:${id}`, name}))
    .sort((left, right) => left.name.localeCompare(right.name));
  cachedOptionsVersion = version;
}

export function damageSpeciesOptions(): ReadonlyArray<{id: string; name: string}> {
  ensureOptionCaches();
  return cachedSpeciesOptions;
}

export function damageNatureOptions(): ReadonlyArray<{id: string; name: string}> {
  ensureOptionCaches();
  return cachedNatureOptions;
}

export function parseDamageInteger(value: string, minimum: number, maximum: number): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : null;
}

export function createDamageTargetDraft(): DamageTargetDraft {
  return {
    speciesId: '',
    level: '',
    nature: '',
    ability: '',
    ivs: {hp: '', atk: '', def: '', spa: '', spd: '', spe: ''},
    evs: {hp: '', atk: '', def: '', spa: '', spd: '', spe: ''},
  };
}

export function createDamageConfirmations(): DamageConfirmations {
  return {
    rulesetMatchesActiveWorld: false,
    actorBaselineConfirmed: false,
    actorFullHpConfirmed: false,
    targetBaselineConfirmed: false,
    fieldBaselineConfirmed: false,
  };
}

export function createDamagePlannerState(identity: DamageWorkspaceIdentity): DamagePlannerState {
  return {
    identity,
    currentSlotIndex: 0,
    candidateMoveId: '',
    target: createDamageTargetDraft(),
    confirmations: createDamageConfirmations(),
    phase: 'idle',
    result: null,
    batch: [],
    error: null,
    activeRequestId: null,
  };
}

export function sameDamageIdentity(left: DamageWorkspaceIdentity, right: DamageWorkspaceIdentity): boolean {
  return left.individualUuid === right.individualUuid && left.revision === right.revision;
}

function clearCalculation(state: DamagePlannerState): DamagePlannerState {
  return {
    ...state,
    phase: 'idle',
    result: null,
    batch: [],
    error: null,
    activeRequestId: null,
  };
}

export function damagePlannerReducer(state: DamagePlannerState, action: DamagePlannerAction): DamagePlannerState {
  if (action.type === 'identity-changed') {
    if (sameDamageIdentity(state.identity, action.identity)) return state;
    return {
      ...state,
      identity: action.identity,
      currentSlotIndex: 0,
      candidateMoveId: '',
      confirmations: createDamageConfirmations(),
      phase: 'idle',
      result: null,
      batch: [],
      error: null,
      activeRequestId: null,
    };
  }

  if (!sameDamageIdentity(state.identity, action.identity)) return state;

  switch (action.type) {
    case 'candidate-selected':
      return {...clearCalculation(state), candidateMoveId: action.candidateMoveId};
    case 'slot-selected':
      return {...clearCalculation(state), currentSlotIndex: action.slotIndex};
    case 'training-applied':
      return {
        ...clearCalculation(state),
        target: {...state.target, ...damageTrainingStats(action.training)},
      };
    case 'target-updated':
      return {
        ...clearCalculation(state),
        target: {
          ...state.target,
          ...action.patch,
          ...(action.patch.speciesId !== undefined ? {ability: ''} : {}),
        },
      };
    case 'stat-updated':
      return {
        ...clearCalculation(state),
        target: {
          ...state.target,
          [action.group]: {...state.target[action.group], [action.stat]: action.value},
        },
      };
    case 'confirmation-updated':
      return {
        ...clearCalculation(state),
        confirmations: {...state.confirmations, [action.key]: action.checked},
      };
    case 'calculation-started':
      return {
        ...state,
        phase: 'calculating',
        result: null,
        error: null,
        activeRequestId: action.requestId,
      };
    case 'calculation-succeeded':
      if (state.activeRequestId !== action.requestId) return state;
      return {
        ...state,
        phase: 'result',
        result: action.result,
        batch: action.batch ?? [],
        error: null,
        activeRequestId: null,
      };
    case 'calculation-failed':
      if (state.activeRequestId !== action.requestId) return state;
      return {...state, phase: 'error', result: null, error: action.error, activeRequestId: null};
    case 'calculation-invalidated':
      return clearCalculation(state);
  }
}

export type DamageCandidateMove = PlayerIndividual['learnedMoves'][number];

export function damageCandidateMoves(individual: PlayerIndividual): DamageCandidateMove[] {
  const catalog = getActivePackCatalog();
  const seenMoves = new Set<string>();
  return individual.learnedMoves.filter((move) => {
    if (individual.equippedMoves.some((equipped) => equipped.id === move.id) || !catalog.moves[move.id] || seenMoves.has(move.id))
      return false;
    seenMoves.add(move.id);
    return true;
  });
}

export function damageActorBlocker(individual: PlayerIndividual): string | null {
  const catalog = getActivePackCatalog();
  if (individual.formId !== 'normal' || !catalog.species[individual.speciesId])
    return 'espécie ou forma não pertence ao catálogo normal compatível';
  if (individual.level === null || individual.level < 1 || individual.level > 100) return 'nível do Pokémon não foi capturado';
  if (!individual.observed.nature || !catalog.natures[individual.observed.nature])
    return 'natureza do Pokémon não foi capturada ou não está mapeada';
  if (!individual.observed.ability || !catalog.abilities[individual.observed.ability])
    return 'habilidade do Pokémon não foi capturada ou não está mapeada';
  const species = catalog.species[individual.speciesId];
  const abilityId = individual.observed.ability.startsWith('cobblemon:')
    ? individual.observed.ability
    : `cobblemon:${individual.observed.ability}`;
  if (!species.abilities.includes(abilityId)) return 'habilidade observada não pertence ao mapeamento da espécie';
  if (individual.observed.heldItem !== null && heldItemCatalogName(individual.observed.heldItem) === null)
    return `o item segurado ${titleCaseId(individual.observed.heldItem)} não está no catálogo compatível`;
  if (individual.battleStats.hyperTrainedIvs === undefined) return 'o treino especial não foi capturado';
  for (const stat of DAMAGE_STATS) {
    const override = individual.battleStats.hyperTrainedIvs[stat];
    if (override.state !== 'known') return 'algum potencial efetivo permanece desconhecido';
    if (override.value === null && individual.battleStats.ivs[stat].state !== 'known')
      return 'algum potencial efetivo permanece desconhecido';
    if (individual.battleStats.evs[stat].state !== 'known') return 'algum ponto de treino permanece desconhecido';
  }
  if (individual.equippedMovesKnown !== true || individual.learnedMovesKnown !== true)
    return 'listas de golpes equipados/aprendidos não foram capturadas';
  if (!individual.equippedMoves.some((move) => damageMoveSupported(move.id)))
    return 'nenhum golpe equipado pertence ao subconjunto direto compatível';
  if (damageCandidateMoves(individual).length === 0) return 'não há golpe aprendido compatível para comparar';
  return null;
}

export function damageSwapBlocker(individual: PlayerIndividual, slotIndex: number, candidateMoveId: string): string | null {
  const actorBlocker = damageActorBlocker(individual);
  if (actorBlocker) return actorBlocker;
  if (!damageMoveSupported(individual.equippedMoves[slotIndex]?.id ?? ''))
    return `o golpe equipado ${slotIndex + 1} não pertence ao subconjunto direto compatível`;
  if (!damageCandidateMoves(individual).some((move) => move.id === candidateMoveId))
    return 'o golpe candidato não pertence ao subconjunto direto compatível';
  return null;
}

export function damageMoveSupported(moveId: string): boolean {
  return Boolean(getActivePackCatalog().moves[moveId]);
}

export type DamagePlannerView = {
  blocker: string | null;
  candidateMoves: DamageCandidateMove[];
  profileBlocker: string | null;
  confirmationBlocker: boolean;
  selectedSpecies: PackCatalogSummary['species'][string] | undefined;
  abilities: Array<{id: string; name: string}>;
  training: DamageTrainingOption | null;
  ready: boolean;
};

export function getDamagePlannerView(individual: PlayerIndividual | null, state: DamagePlannerState): DamagePlannerView {
  const catalog = getActivePackCatalog();
  const natureOptions = damageNatureOptions();
  const candidateMoves = individual ? damageCandidateMoves(individual) : [];
  const blocker = !individual
    ? 'Selecione um Pokémon da captura para iniciar um cálculo.'
    : state.identity.individualUuid !== individual.uuid
      ? 'O Pokémon selecionado mudou. Atualize a captura do cálculo.'
      : damageActorBlocker(individual);
  const selectedSpecies = catalog.species[state.target.speciesId];
  const abilities =
    selectedSpecies?.abilities.filter((id) => Boolean(catalog.abilities[id])).map((id) => ({id, name: catalog.abilities[id]})) ?? [];

  let profileBlocker: string | null = null;
  if (!damageMoveSupported(individual?.equippedMoves[state.currentSlotIndex]?.id ?? ''))
    profileBlocker = 'escolha um golpe equipado compatível';
  else if (!state.candidateMoveId || !candidateMoves.some((move) => move.id === state.candidateMoveId))
    profileBlocker = 'escolha um golpe aprendido compatível';
  else if (!selectedSpecies) profileBlocker = 'escolha uma espécie do catálogo compatível';
  else if (parseDamageInteger(state.target.level, 1, 100) === null) profileBlocker = 'informe um nível entre 1 e 100';
  else if (!natureOptions.some((nature) => nature.id === state.target.nature)) profileBlocker = 'escolha uma natureza mapeada';
  else if (!abilities.some((ability) => ability.id === state.target.ability))
    profileBlocker = 'escolha uma habilidade disponível para a espécie';
  else if (DAMAGE_STATS.some((stat) => parseDamageInteger(state.target.ivs[stat], 0, 31) === null))
    profileBlocker = 'informe os seis potenciais do alvo, de 0 a 31';
  else if (DAMAGE_STATS.some((stat) => parseDamageInteger(state.target.evs[stat], 0, 252) === null))
    profileBlocker = 'informe os seis pontos de treino do alvo, de 0 a 252';
  else if (DAMAGE_STATS.reduce((sum, stat) => sum + Number(state.target.evs[stat]), 0) > 510)
    profileBlocker = 'a soma dos pontos de treino do alvo não pode exceder 510';

  const confirmationBlocker = DAMAGE_CONFIRMATION_KEYS.some((key) => !state.confirmations[key]);
  const ready = !blocker && !profileBlocker && !confirmationBlocker && state.phase !== 'calculating';
  return {
    blocker,
    candidateMoves,
    profileBlocker,
    confirmationBlocker,
    selectedSpecies,
    abilities,
    training: damageTrainingFrom(state.target),
    ready,
  };
}

export function buildRealDamageRequest(
  individual: PlayerIndividual | null,
  snapshot: PlayerSnapshot | null,
  state: DamagePlannerState,
): RealDamageRequest | null {
  if (!individual || !snapshot || state.identity.individualUuid !== individual.uuid || !getDamagePlannerView(individual, state).ready)
    return null;
  const level = parseDamageInteger(state.target.level, 1, 100);
  if (level === null) return null;
  const ivs = Object.fromEntries(DAMAGE_STATS.map((stat) => [stat, parseDamageInteger(state.target.ivs[stat], 0, 31)])) as Record<
    PlayerStat,
    number | null
  >;
  const evs = Object.fromEntries(DAMAGE_STATS.map((stat) => [stat, parseDamageInteger(state.target.evs[stat], 0, 252)])) as Record<
    PlayerStat,
    number | null
  >;
  if (Object.values(ivs).some((value) => value === null) || Object.values(evs).some((value) => value === null)) return null;

  return {
    sources: snapshot.sources.map((source) => ({kind: source.kind, sha256: source.sha256})),
    individualUuid: individual.uuid,
    currentSlotIndex: state.currentSlotIndex,
    candidateMoveId: state.candidateMoveId,
    target: {
      speciesId: state.target.speciesId,
      formId: 'normal',
      level,
      nature: state.target.nature,
      ability: state.target.ability,
      ivs: ivs as Record<PlayerStat, number>,
      evs: evs as Record<PlayerStat, number>,
    },
    assumptions: {
      rulesetMatchesActiveWorld: true,
      actorBaselineConfirmed: true,
      actorFullHpConfirmed: true,
      targetBaselineConfirmed: true,
      fieldBaselineConfirmed: true,
    },
  };
}
