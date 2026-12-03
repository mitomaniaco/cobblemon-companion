import {lazy, Suspense, useCallback, useEffect, useRef, useState} from 'react';
import {
  Archive,
  ArrowClockwise,
  ArrowsLeftRight,
  Compass,
  Flask,
  Info,
  Lifebuoy,
  LockSimple,
  SignOut,
  Sword,
  UsersThree,
} from '@phosphor-icons/react';
import {DemoWorkspace} from '../features/demo/DemoWorkspace';
import {useDamagePlanner} from '../features/damage/controller';
import {CollectionWorkspace} from '../features/collection/CollectionWorkspace';
import {IndividualWorkspace} from '../features/individual/IndividualWorkspace';
import type {IndividualWorkspaceTab} from '../features/individual/IndividualWorkspace';
import {
  getCompanionApi,
  type DataSource,
  type GuideTeamMember,
  type PackContext,
  type PlayerSnapshot,
  type SaveProfile,
} from '../platform/api';
import {guideCalculationTarget, type GuideTab} from '../features/guide/guide-model';
import {useGuide} from '../features/guide/useGuide';
import {useBattlePlan} from '../features/guide/useBattlePlan';
import {useEvolutionPlan} from '../features/guide/useEvolutionPlan';
import {useCapturePlan} from '../features/guide/useCapturePlan';
import {useTrainingPlan} from '../features/guide/useTrainingPlan';
import {useTeamOutlook} from '../features/guide/useTeamOutlook';
import {resolveEffectiveLevelCap, useLevelCapState} from '../features/guide/level-cap-state';
import {useGuideProgress} from '../features/guide/useGuideProgress';
import {usePlayerAvatar} from '../features/guide/usePlayerAvatar';
import {accountWriteTimestamp, formatAccountTimestamp, saveAccountWarnings, selectedSaveAccount} from './account-source-model';
import type {SaveAccount} from './account-source-model';
import {usePackContext, type PackContextState} from './usePackContext';
import {useSaveAccounts, type SaveAccountsUiState} from './useSaveAccounts';
import {useTrainerSession, type TrainerSessionRefreshOptions} from './useTrainerSession';
import {scrubDiagnosticText} from '../platform/diagnostics';
import {Button, Dialog, PokeBallMark, setArtworkManifest, StatusMessage, Switch, type ArtworkManifest} from '../ui';
import styles from './TrainerApp.module.css';

const DamageWorkspace = lazy(() => import('../features/damage/DamageWorkspace').then((module) => ({default: module.DamageWorkspace})));
const HelpWorkspace = lazy(() => import('./HelpWorkspace'));
const GuideWorkspace = lazy(() => import('../features/guide/GuideWorkspace').then((module) => ({default: module.GuideWorkspace})));

type Workspace = 'guide' | 'team' | 'pc' | 'help' | 'damage' | 'demo';
type CompactPanel = 'collection' | 'detail';
type FocusRequest = CompactPanel | 'help';

type CollectionView = 'team' | 'pc';

type CollectionState = {
  search: string;
  boxFilter: string | null;
};

const INITIAL_COLLECTION_STATE: Record<CollectionView, CollectionState> = {
  team: {search: '', boxFilter: null},
  pc: {search: '', boxFilter: null},
};

type NavigationItem = {
  id: Workspace;
  label: string;
  Icon: typeof UsersThree;
};

const PRIMARY_NAVIGATION: NavigationItem[] = [
  {id: 'guide', label: 'Guia', Icon: Compass},
  {id: 'team', label: 'Equipe', Icon: UsersThree},
  {id: 'pc', label: 'PC', Icon: Archive},
  {id: 'damage', label: 'Dano', Icon: Sword},
];

const SECONDARY_NAVIGATION: NavigationItem[] = [
  {id: 'demo', label: 'Comparação fixa', Icon: ArrowsLeftRight},
  {id: 'help', label: 'Ajuda e diagnóstico', Icon: Lifebuoy},
];

const captureChipFormat = new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});

function formatCaptureTime(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'medium'}).format(timestamp)
    : 'Desconhecida';
}

function formatAccountTime(value: string | null) {
  return formatAccountTimestamp(value, 'pt-BR');
}
function safeAccountName(value: string) {
  return scrubDiagnosticText(value);
}

function formatCaptureChip(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? `Captura de ${captureChipFormat.format(timestamp)}` : 'Captura sem data conhecida';
}

function workspaceTitle(workspace: Workspace) {
  if (workspace === 'guide') return 'Guia';
  if (workspace === 'team') return 'Equipe';
  if (workspace === 'pc') return 'PC';
  if (workspace === 'damage') return 'Planejador de dano';
  if (workspace === 'demo') return 'Comparação fixa';
  return 'Ajuda e diagnóstico';
}

function loaderDisplayName(loader: string) {
  if (loader === 'neoforge') return 'NeoForge';
  if (loader === 'forge') return 'Forge';
  if (loader === 'fabric') return 'Fabric';
  return loader;
}

function formatPcTime(pcLastWriteAt: string | null, snapshot: PlayerSnapshot | null) {
  if (pcLastWriteAt !== null) return formatAccountTime(pcLastWriteAt);
  if (snapshot && !snapshot.sources.some((source) => source.kind === 'pc')) return 'ainda não criado';
  return 'Desconhecida';
}

function PackBadgeIcon({src, className}: {src: string | null; className: string}) {
  if (src) {
    return <img className={className} src={src} alt="" aria-hidden="true" />;
  }
  return <PokeBallMark className={className} variant="filled" />;
}

function CaptureStatus({
  snapshot,
  accountState,
  packContext,
  onOpenCaptureDialog,
}: {
  snapshot: PlayerSnapshot | null;
  accountState: SaveAccountsUiState;
  packContext: PackContext;
  onOpenCaptureDialog(): void;
}) {
  const account = selectedSaveAccount(accountState);
  const warnings = saveAccountWarnings(accountState);
  const packTooltip = `${packContext.pack.name} · Cobblemon ${packContext.pack.cobblemonVersion} · ${loaderDisplayName(packContext.pack.loader)}`;
  return (
    <div className={styles.captureStatus}>
      <div className={styles.captureChipsRow}>
        <button
          type="button"
          className={styles.packSeal}
          aria-label={`Modpack ativo: ${packContext.pack.name}. Abrir perfis e detalhes da captura`}
          data-tooltip={packTooltip}
          onClick={onOpenCaptureDialog}
        >
          <PackBadgeIcon src={packContext.iconDataUrl} className={styles.packSealIcon} />
          <span className={styles.packSealLabel}>{packContext.pack.name}</span>
        </button>
        <span className={styles.captureChip}>{snapshot ? formatCaptureChip(snapshot.capturedAt) : 'Sem captura'}</span>
      </div>
      {account ? (
        <section className={styles.captureAccount} aria-label="Conta selecionada">
          <strong>{safeAccountName(account.name)}</strong>
          <span>Party · {formatAccountTime(account.partyLastWriteAt)}</span>
          <span>PC · {formatPcTime(account.pcLastWriteAt, snapshot)}</span>
          {(warnings.sameName || warnings.newerAccount) && (
            <span className={styles.captureAccountWarning} role="status">
              {warnings.sameName && 'Há outra conta com o mesmo nome. '}
              {warnings.newerAccount && 'Há dados mais recentes em outra conta. '}
              Confira a escolha em Captura.
            </span>
          )}
        </section>
      ) : accountState.phase === 'loading' ? (
        <span className={styles.captureAccountLoading} role="status">
          Lendo conta…
        </span>
      ) : null}
      {accountState.phase === 'ready' && accountState.selectingAccountId !== null && (
        <span className={styles.captureAccountLoading} role="status">
          Salvando a seleção da conta…
        </span>
      )}
      {accountState.phase === 'ready' && accountState.selectionError && (
        <span className={styles.captureAccountWarning} role="alert">
          Não foi possível selecionar a conta. A conta atual foi mantida.
        </span>
      )}
      {accountState.phase === 'selection-refresh-error' && (
        <span className={styles.captureAccountWarning} role="alert">
          Conta selecionada, mas horários desconhecidos. Atualize a lista em Captura.
        </span>
      )}
    </div>
  );
}

function SaveProfilePicker({state, onReload, onSelect}: {state: PackContextState; onReload(): void; onSelect(profile: SaveProfile): void}) {
  const activePack = state.context.pack;
  return (
    <section className={styles.profileSection} aria-labelledby="save-profiles-title">
      <h3 id="save-profiles-title" className={styles.detailsHeading}>
        Perfil e modpack
      </h3>
      {state.profilesPhase === 'loading' ? (
        <div className={styles.accountSkeleton} role="status" aria-label="Carregando perfis" aria-busy="true">
          <span />
        </div>
      ) : state.profilesPhase === 'error' ? (
        <>
          <StatusMessage tone="error" title="Não foi possível listar os perfis">
            Tente carregar a lista novamente.
          </StatusMessage>
          <Button variant="quiet" onPress={onReload}>
            Tentar novamente
          </Button>
        </>
      ) : state.profiles.length === 0 ? (
        <div className={styles.profileStatic}>
          <PackBadgeIcon src={state.context.iconDataUrl} className={styles.profileIcon} />
          <div className={styles.profileBody}>
            <span className={styles.profileHeading}>
              <strong>{activePack.name}</strong>
              <span className={styles.accountSelected}>Ativo</span>
            </span>
            <span className={styles.profileMeta}>
              Cobblemon {activePack.cobblemonVersion} · {loaderDisplayName(activePack.loader)}
            </span>
          </div>
        </div>
      ) : (
        <>
          {state.selectionError && (
            <StatusMessage tone="error" title="Não foi possível trocar de perfil">
              O perfil atual foi mantido. Tente novamente.
            </StatusMessage>
          )}
          <ul className={styles.profileList} aria-label="Perfis configurados">
            {state.profiles.map((profile) => {
              const isActive = profile.id === state.activeProfileId || profile.isActive;
              const isBusy = state.selectingProfileId !== null;
              return (
                <li key={profile.id}>
                  <Button
                    className={styles.profileOption}
                    aria-pressed={isActive}
                    isDisabled={isBusy || isActive}
                    onPress={() => onSelect(profile)}
                  >
                    <PackBadgeIcon src={profile.iconDataUrl} className={styles.profileIcon} />
                    <span className={styles.profileBody}>
                      <span className={styles.profileHeading}>
                        <strong>{scrubDiagnosticText(profile.label)}</strong>
                        {isActive && <span className={styles.accountSelected}>Ativo</span>}
                        {state.selectingProfileId === profile.id && <span>Trocando…</span>}
                      </span>
                      <span className={styles.profileMeta}>
                        {profile.label === profile.packName ? '' : `${profile.packName} · `}Cobblemon {profile.cobblemonVersion} ·{' '}
                        {loaderDisplayName(profile.loader)}
                      </span>
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function SaveAccountPicker({
  state,
  onReload,
  onSelect,
}: {
  state: SaveAccountsUiState;
  onReload(): void;
  onSelect(account: SaveAccount): void;
}) {
  const warnings = saveAccountWarnings(state);

  return (
    <section className={styles.accountSection} aria-labelledby="save-accounts-title">
      <h3 id="save-accounts-title" className={styles.detailsHeading}>
        Conta do jogador
      </h3>
      {state.phase === 'loading' ? (
        <div className={styles.accountSkeleton} role="status" aria-label="Carregando contas" aria-busy="true">
          <span />
          <span />
        </div>
      ) : state.phase === 'unavailable' ? (
        <StatusMessage tone="info" title="Seletor de contas indisponível">
          A versão atual da bridge ainda não oferece a lista de contas.
        </StatusMessage>
      ) : state.phase === 'error' ? (
        <StatusMessage tone="error" title="Não foi possível listar as contas">
          Tente carregar a lista novamente.
        </StatusMessage>
      ) : state.phase === 'selection-refresh-error' ? (
        <StatusMessage tone="error" title="Não foi possível atualizar as contas após a seleção">
          A escolha foi salva, mas os horários da party e do PC são desconhecidos até carregar a lista novamente.
        </StatusMessage>
      ) : state.accounts.length === 0 ? (
        <p className={styles.detailsEmpty}>Nenhuma conta de save encontrada.</p>
      ) : (
        <>
          {warnings.sameName && (
            <StatusMessage tone="warning" title="Há outra entrada com o mesmo nome">
              Só contas com arquivos locais de party ou PC podem ser selecionadas; confirme as datas antes de trocar.
            </StatusMessage>
          )}
          {warnings.newerAccount && (
            <StatusMessage tone="warning" title="Há dados mais recentes de outra conta">
              {safeAccountName(warnings.newerAccount.name)} · última gravação{' '}
              {formatAccountTime(accountWriteTimestamp(warnings.newerAccount))}. A conta atual foi mantida até você escolher.
            </StatusMessage>
          )}
          {state.selectionError && (
            <StatusMessage tone="error" title="Não foi possível selecionar essa conta">
              A configuração não foi alterada. Tente novamente.
            </StatusMessage>
          )}
          <ul className={styles.accountList} aria-label="Contas de save disponíveis">
            {state.accounts.map((account) => {
              const isSelected = account.id === state.selectedAccountId || account.isSelected;
              const isBusy = state.selectingAccountId !== null;
              return (
                <li key={account.id}>
                  <Button
                    className={styles.accountOption}
                    aria-pressed={isSelected}
                    isDisabled={isBusy || isSelected || !account.selectable}
                    onPress={() => onSelect(account)}
                  >
                    <span className={styles.accountOptionHeading}>
                      <strong>{safeAccountName(account.name)}</strong>
                      {!account.selectable && (
                        <span className={styles.accountUnavailable}>Sem arquivo local de party/PC · não selecionável</span>
                      )}
                      {isSelected && <span className={styles.accountSelected}>Selecionada</span>}
                      {state.selectingAccountId === account.id && <span>Selecionando…</span>}
                    </span>
                    <span>Party · {formatAccountTime(account.partyLastWriteAt)}</span>
                    <span>PC · {formatAccountTime(account.pcLastWriteAt)}</span>
                    <span className={styles.accountLatest}>Última gravação · {formatAccountTime(accountWriteTimestamp(account))}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {(state.phase === 'error' || state.phase === 'selection-refresh-error' || state.phase === 'ready') && (
        <Button variant="quiet" onPress={onReload} isDisabled={state.phase === 'ready' && state.selectingAccountId !== null}>
          Atualizar lista de contas
        </Button>
      )}
    </section>
  );
}

function CaptureDetails({
  snapshot,
  packState,
  accountState,
  onReloadProfiles,
  onSelectProfile,
  onReloadAccounts,
  onSelectAccount,
}: {
  snapshot: PlayerSnapshot | null;
  packState: PackContextState;
  accountState: SaveAccountsUiState;
  onReloadProfiles(): void;
  onSelectProfile(profile: SaveProfile): void;
  onReloadAccounts(): void;
  onSelectAccount(account: SaveAccount): void;
}) {
  const warningCount = snapshot?.warnings?.length;

  return (
    <div className={styles.captureDetails}>
      <SaveProfilePicker state={packState} onReload={onReloadProfiles} onSelect={onSelectProfile} />
      <SaveAccountPicker state={accountState} onReload={onReloadAccounts} onSelect={onSelectAccount} />
      {snapshot && (
        <>
          <dl className={styles.captureFacts}>
            <div>
              <dt>Capturada em</dt>
              <dd>{formatCaptureTime(snapshot.capturedAt)}</dd>
            </div>
            <div>
              <dt>Mundo</dt>
              <dd>{scrubDiagnosticText(snapshot.worldName)}</dd>
            </div>
            <div>
              <dt>Consistência</dt>
              <dd>Melhor esforço (best-effort)</dd>
            </div>
            <div>
              <dt>Avisos</dt>
              <dd>{warningCount === undefined ? 'Não capturados' : `${warningCount}`}</dd>
            </div>
          </dl>
          <section aria-labelledby="capture-sources-title">
            <h3 id="capture-sources-title" className={styles.detailsHeading}>
              Arquivos de origem
            </h3>
            {snapshot.sources.length === 0 ? (
              <p className={styles.detailsEmpty}>Nenhum arquivo de origem registrado.</p>
            ) : (
              <ul className={styles.sourceList}>
                {snapshot.sources.map((source) => (
                  <li key={source.kind}>
                    <span>{source.kind === 'party' ? 'Equipe' : 'PC'}</span>
                    <span>Modificado em {formatCaptureTime(source.modifiedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="capture-warnings-title">
            <h3 id="capture-warnings-title" className={styles.detailsHeading}>
              Avisos completos
            </h3>
            {snapshot.warnings === undefined ? (
              <p className={styles.detailsEmpty}>Os avisos não foram capturados.</p>
            ) : snapshot.warnings.length === 0 ? (
              <p className={styles.detailsEmpty}>Nenhum aviso registrado.</p>
            ) : (
              <ul className={styles.warningList}>
                {snapshot.warnings.map((warning) => (
                  <li key={warning}>{scrubDiagnosticText(warning)}</li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function LoadingSkeleton({title}: {title: string}) {
  return (
    <section className={styles.loadingState} aria-busy="true" aria-live="polite">
      <h2>{title}</h2>
      <div className={styles.loadingSlots} aria-hidden="true">
        {Array.from({length: 6}, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static loading skeleton with fixed count of 6, never reorders
          <div className={styles.loadingSlot} key={index} />
        ))}
      </div>
    </section>
  );
}

function SourceSwitchState({target}: {target: DataSource}) {
  return <LoadingSkeleton title={target === 'demo' ? 'Preparando a demonstração…' : 'Voltando ao save…'} />;
}

function NoSnapshotState({
  phase,
  error,
  onRefresh,
  onOpenHelp,
  onOpenDemo,
}: {
  phase: 'idle' | 'loading' | 'loaded' | 'error';
  error: string | null;
  onRefresh(): void;
  onOpenHelp(): void;
  onOpenDemo(): void;
}) {
  if (phase === 'loading') return <LoadingSkeleton title="Lendo o save…" />;

  if (phase === 'error') {
    return (
      <section className={styles.emptyWorkspace}>
        <StatusMessage tone="error" title="A leitura não foi concluída">
          {error || 'A ponte local não conseguiu ler a captura.'}
        </StatusMessage>
        <div className={styles.emptyActions}>
          <Button variant="primary" onPress={onRefresh}>
            Tentar novamente
          </Button>
          <Button variant="secondary" onPress={onOpenDemo}>
            <Flask aria-hidden="true" weight="bold" />
            Abrir demonstração
          </Button>
        </div>
        <p>Veja o app com dados de exemplo enquanto o save não está disponível.</p>
      </section>
    );
  }

  return (
    <section className={styles.emptyWorkspace}>
      <PokeBallMark className={styles.idleMark} />
      <h2>Nenhuma captura ainda</h2>
      <p>Leia a equipe e o PC do seu save. Nada é gravado no jogo.</p>
      <div className={styles.emptyActions}>
        <Button variant="primary" onPress={onRefresh}>
          Atualizar do save
        </Button>
        <Button variant="quiet" onPress={onOpenHelp}>
          Primeira vez? Abrir ajuda
        </Button>
        <Button variant="quiet" data-tooltip="Veja o app com dados de exemplo enquanto o save não está disponível." onPress={onOpenDemo}>
          <Flask aria-hidden="true" weight="bold" />
          Abrir demonstração
        </Button>
      </div>
    </section>
  );
}

function RouteFallback({blocks}: {blocks: number}) {
  return (
    <div className={styles.routeFallback} aria-busy="true" aria-hidden="true">
      {Array.from({length: blocks}, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton with fixed count, never reorders
        <div className={styles.routeFallbackBlock} key={index} />
      ))}
    </div>
  );
}

function NavigationGroup({items, workspace, onNavigate}: {items: NavigationItem[]; workspace: Workspace; onNavigate(id: Workspace): void}) {
  return items.map(({id, label, Icon}) => (
    <Button
      key={id}
      className={`${styles.navButton}${workspace === id ? ` ${styles.navButtonActive}` : ''}`}
      variant="quiet"
      aria-current={workspace === id ? 'page' : undefined}
      onPress={() => onNavigate(id)}
    >
      <Icon className={styles.navIcon} aria-hidden="true" weight={workspace === id ? 'fill' : 'regular'} />
      <span>{label}</span>
    </Button>
  ));
}

export function TrainerApp() {
  const api = useCallback(() => getCompanionApi(), []);
  const [sourceRevision, setSourceRevision] = useState(0);
  const session = useTrainerSession(api);
  const packState = usePackContext(api, sourceRevision);
  const saveAccounts = useSaveAccounts(api, () => refreshSnapshot({supersedePending: true}), sourceRevision);
  const [workspace, setWorkspace] = useState<Workspace>('guide');
  const [damageReturnWorkspace, setDamageReturnWorkspace] = useState<Exclude<Workspace, 'damage'>>('team');
  const [detailTab, setDetailTab] = useState<IndividualWorkspaceTab>('summary');
  const [guideTab, setGuideTab] = useState<GuideTab>('team');
  const [compactPanel, setCompactPanel] = useState<CompactPanel>('collection');
  const [collectionStates, setCollectionStates] = useState(INITIAL_COLLECTION_STATE);
  const [snapshotRevision, setSnapshotRevision] = useState(0);
  const [isWideLayout, setIsWideLayout] = useState(() => window.matchMedia('(min-width: 1100px)').matches);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [isCaptureDialogOpen, setIsCaptureDialogOpen] = useState(false);
  const accountSelectionPendingRef = useRef(false);
  const profileSelectionPendingRef = useRef(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [switchingSource, setSwitchingSource] = useState<DataSource | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [pendingCalculation, setPendingCalculation] = useState<{uuid: string; candidateMoveId?: string; slotIndex?: number} | null>(null);
  const pushedSnapshotRef = useRef<(snapshot: PlayerSnapshot) => void>(() => undefined);
  const previousSelectionRef = useRef<string | null>(session.selectedUuid);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1100px)');
    const update = () => setIsWideLayout(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (session.phase !== 'loaded' || !session.snapshot) return;
    const validBoxes = new Set(
      session.snapshot.individuals.flatMap((individual) =>
        individual.location.container === 'pc' ? [String(individual.location.box)] : [],
      ),
    );
    setCollectionStates((current) => {
      if (current.pc.boxFilter === null || validBoxes.has(current.pc.boxFilter)) return current;
      return {...current, pc: {...current.pc, boxFilter: null}};
    });
  }, [session.phase, session.snapshot]);

  useEffect(() => {
    if (previousSelectionRef.current === session.selectedUuid) return;
    previousSelectionRef.current = session.selectedUuid;
    setDetailTab('summary');
  }, [session.selectedUuid]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: dependencies are intentional triggers for focus management on layout/workspace changes
  useEffect(() => {
    if (!focusRequest) return;
    const panel =
      focusRequest === 'help'
        ? document.querySelector<HTMLElement>('[aria-labelledby="help-title"]')
        : focusRequest === 'collection'
          ? document.querySelector<HTMLElement>('[data-testid="collection"]')
          : document.querySelector<HTMLElement>('[data-testid="individual-details"]');
    const selectedItem =
      focusRequest === 'collection' && session.selectedUuid !== null
        ? (Array.from(document.querySelectorAll<HTMLElement>('[data-individual-id]')).find(
            (element) => element.dataset.individualId === session.selectedUuid,
          ) ?? null)
        : null;
    const target =
      focusRequest === 'collection' ? (selectedItem ?? panel?.querySelector<HTMLElement>('h2')) : panel?.querySelector<HTMLElement>('h2');
    target?.focus({preventScroll: true});
    if (focusRequest === 'collection' && selectedItem) selectedItem.scrollIntoView({block: 'nearest'});
    setFocusRequest(null);
  }, [compactPanel, focusRequest, isWideLayout, session.selectedUuid, workspace]);

  const selectedIndividual = session.snapshot?.individuals.find((individual) => individual.uuid === session.selectedUuid) ?? null;
  const damageController = useDamagePlanner(api, selectedIndividual, session.snapshot, snapshotRevision);
  const {input: levelCapInput, setInput: setLevelCapInput, debouncedLevelCap, respectLevelCap, setRespectLevelCap} = useLevelCapState();
  const progress = useGuideProgress(api, sourceRevision);
  const progressKey = progress.status === 'ready' ? JSON.stringify(progress.value) : progress.status;
  const hasLevelCap = packState.context.pack.capabilities.levelCap;
  const effectiveLevelCap = hasLevelCap
    ? resolveEffectiveLevelCap(levelCapInput, debouncedLevelCap, progress.status === 'ready' ? progress.value.levelCap : null)
    : null;
  const packKey = `${packState.context.pack.id}#${sourceRevision}`;
  const guide = useGuide(api, session.snapshot, workspace === 'guide', effectiveLevelCap, respectLevelCap, progressKey, packKey);
  const playerAvatar = usePlayerAvatar(api, workspace === 'guide');
  const selectedAccountName = selectedSaveAccount(saveAccounts.state)?.name;
  const playerName = selectedAccountName ? safeAccountName(selectedAccountName) : null;
  // Modo de teste da UI: a ponte de teste entrega um manifesto de artwork sintético (a produção não tem essa ponte).
  useEffect(() => {
    const testBridge = (window.cobblemonCompanion as {test?: {getArtworkManifest?: () => Promise<ArtworkManifest>}} | undefined)?.test;
    if (!testBridge?.getArtworkManifest) return;
    void testBridge.getArtworkManifest().then(setArtworkManifest, () => undefined);
  }, []);
  const battlePlan = useBattlePlan(api, session.snapshot, guide.result, effectiveLevelCap, respectLevelCap);
  const outlook = useTeamOutlook(api, session.snapshot, guide.result, effectiveLevelCap);
  const evolutions = useEvolutionPlan(api, session.snapshot, guide.result, outlook.result, effectiveLevelCap);
  const captures = useCapturePlan(api, session.snapshot, guide.result, effectiveLevelCap);
  const training = useTrainingPlan(api, session.snapshot, guide.result, outlook.result, effectiveLevelCap);

  useEffect(() => {
    let unsubscribe = () => {};
    try {
      unsubscribe = api().onSnapshotChanged((snapshot) => pushedSnapshotRef.current(snapshot));
    } catch {
      // Ponte sem monitoramento do save: a leitura manual continua disponível.
    }
    return unsubscribe;
  }, [api]);

  // Leitura inicial automática: sempre acontece ao abrir (o interruptor só controla o monitoramento contínuo).
  // O monitoramento liga depois, para que uma mudança do save não concorra com a primeira leitura.
  const initialReadStartedRef = useRef(false);
  const autoRefreshRef = useRef(autoRefresh);
  autoRefreshRef.current = autoRefresh;
  const refreshSessionRef = useRef(session.refresh);
  refreshSessionRef.current = session.refresh;
  useEffect(() => {
    if (initialReadStartedRef.current) return;
    initialReadStartedRef.current = true;
    void Promise.resolve(refreshSessionRef.current())
      .catch(() => undefined)
      .then(() => api().setAutoRefresh(autoRefreshRef.current))
      .catch(() => undefined);
  }, [api]);

  // O Dano só recebe golpe/slot depois que o indivíduo do guia virou o selecionado (a identidade do controlador muda junto).
  // biome-ignore lint/correctness/useExhaustiveDependencies: navigateToDamage lê o estado atual; o gatilho é a seleção concluir
  useEffect(() => {
    if (!pendingCalculation || session.selectedUuid !== pendingCalculation.uuid) return;
    setPendingCalculation(null);
    navigateToDamage(pendingCalculation.candidateMoveId, pendingCalculation.slotIndex);
  }, [pendingCalculation, session.selectedUuid]);
  const isCollectionWorkspace = workspace === 'team' || workspace === 'pc';
  const collectionView: CollectionView = workspace === 'pc' ? 'pc' : 'team';
  const title = workspaceTitle(workspace);
  const safeSessionError = session.error ? scrubDiagnosticText(session.error) : null;
  const warningCount = session.snapshot?.warnings?.length ?? 0;

  async function refreshSnapshot(options?: TrainerSessionRefreshOptions) {
    damageController.invalidateCalculation();
    setSnapshotRevision((revision) => revision + 1);
    setCompactPanel('collection');
    setDetailTab('summary');
    await session.refresh(options);
  }

  pushedSnapshotRef.current = (snapshot: PlayerSnapshot) => {
    // Em demonstração o save não é a fonte: um push tardio do save não pode sobrescrever os dados de exemplo.
    if (switchingSource === 'demo' || session.snapshot?.demo === true) return;
    damageController.invalidateCalculation();
    setSnapshotRevision((revision) => revision + 1);
    session.applySnapshot(snapshot);
  };

  function changeAutoRefresh(enabled: boolean) {
    setAutoRefresh(enabled);
    void Promise.resolve()
      .then(() => api().setAutoRefresh(enabled))
      .then((response) => setAutoRefresh(response.enabled))
      .catch(() => setAutoRefresh(!enabled));
  }

  async function switchDataSource(source: DataSource) {
    setSourceError(null);
    setSwitchingSource(source);
    try {
      // Antes da troca, descarta a montagem do guia em voo: o main a rejeita com "fonte trocada", e essa falha não pode aparecer.
      guide.cancel();
      await api().setDataSource(source);
      setSourceRevision((revision) => revision + 1);
      await refreshSnapshot({supersedePending: true});
    } catch {
      setSourceError('A tela atual foi mantida. Tente de novo em instantes.');
    } finally {
      setSwitchingSource(null);
    }
  }

  function enterDemo() {
    setWorkspace('guide');
    return switchDataSource('demo');
  }

  async function handleSelectProfile(profile: SaveProfile) {
    profileSelectionPendingRef.current = true;
    try {
      guide.cancel();
      const succeeded = await packState.selectProfile(profile);
      if (!succeeded) return;
      setGuideTab('team');
      setIsCaptureDialogOpen(false);
      setSourceRevision((revision) => revision + 1);
      await refreshSnapshot({supersedePending: true});
    } finally {
      profileSelectionPendingRef.current = false;
    }
  }

  function openGuideCalculation(uuid: string, move: GuideTeamMember['moves'][number]) {
    const individual = session.snapshot?.individuals.find((candidate) => candidate.uuid === uuid);
    if (!individual) return;
    setDetailTab('summary');
    session.selectIndividual(uuid);
    setPendingCalculation({uuid, ...guideCalculationTarget(individual, move)});
  }

  function selectIndividual(uuid: string) {
    if (session.selectedUuid !== uuid) setDetailTab('summary');
    session.selectIndividual(uuid);
    setCompactPanel('detail');
    if (!isWideLayout) setFocusRequest('detail');
  }

  function returnToCollection() {
    setCompactPanel('collection');
    setFocusRequest('collection');
  }

  function navigateToDamage(candidateMoveId?: string, slotIndex?: number) {
    if (workspace !== 'damage') setDamageReturnWorkspace(workspace);
    if (candidateMoveId) damageController.selectCandidate(candidateMoveId);
    if (slotIndex !== undefined) damageController.selectSlot(slotIndex);
    setWorkspace('damage');
  }

  function navigateWorkspace(nextWorkspace: Workspace) {
    if (nextWorkspace === 'damage') {
      navigateToDamage();
      return;
    }
    setWorkspace(nextWorkspace);
  }

  function returnFromDamage() {
    setWorkspace(damageReturnWorkspace);
    setFocusRequest(
      damageReturnWorkspace === 'help'
        ? 'help'
        : damageReturnWorkspace === 'guide'
          ? null
          : compactPanel === 'detail'
            ? 'detail'
            : 'collection',
    );
  }

  const noSnapshot = session.snapshot === null;

  return (
    <div className={styles.appShell}>
      <aside className={styles.sidebar} aria-label="Navegação principal">
        <div className={styles.brand}>
          <PokeBallMark className={styles.brandMark} variant="filled" />
          <div className={styles.brandText}>
            <span className={styles.brandName}>Companion</span>
            <span className={styles.brandDescription}>Central de treinador</span>
          </div>
        </div>
        <nav className={styles.navigation} aria-label="Vistas">
          <NavigationGroup items={PRIMARY_NAVIGATION} workspace={workspace} onNavigate={navigateWorkspace} />
          <div className={styles.navDivider} aria-hidden="true" />
          <NavigationGroup items={SECONDARY_NAVIGATION} workspace={workspace} onNavigate={navigateWorkspace} />
        </nav>
        <p className={styles.sidebarFooter}>
          <LockSimple aria-hidden="true" weight="bold" />
          <span>Somente leitura · nada é gravado no save</span>
        </p>
      </aside>

      <div className={styles.mainColumn}>
        <header className={styles.header}>
          <h1 className={styles.visuallyHidden}>{title}</h1>
          {session.snapshot?.demo === true && (
            <>
              <div className={styles.captureStatus}>
                <span
                  className={styles.demoSeal}
                  data-tooltip-heading="Demonstração"
                  data-tooltip="Você está vendo dados de exemplo. Nada é lido do seu save e nada é gravado."
                >
                  <Flask aria-hidden="true" weight="bold" />
                  <span>Demonstração · dados de exemplo</span>
                </span>
              </div>
              <div className={styles.headerActions}>
                <Button variant="secondary" isDisabled={switchingSource !== null} onPress={() => void switchDataSource('save')}>
                  <SignOut aria-hidden="true" weight="bold" />
                  <span>Sair da demonstração</span>
                </Button>
              </div>
            </>
          )}
          {workspace !== 'demo' && session.snapshot?.demo !== true && (
            <>
              <CaptureStatus
                snapshot={session.snapshot}
                accountState={saveAccounts.state}
                packContext={packState.context}
                onOpenCaptureDialog={() => setIsCaptureDialogOpen(true)}
              />
              <div className={styles.headerActions}>
                <Switch isSelected={autoRefresh} onChange={changeAutoRefresh}>
                  Atualizar automaticamente
                </Switch>
                {(session.snapshot || saveAccounts.state.phase !== 'unavailable' || packState.profiles.length > 0) && (
                  <Button
                    className={styles.captureButton}
                    variant="secondary"
                    aria-label="Detalhes da captura"
                    onPress={() => setIsCaptureDialogOpen(true)}
                  >
                    <Info aria-hidden="true" weight="bold" />
                    <span aria-hidden="true">Captura</span>
                    {warningCount > 0 && (
                      <span className={styles.warningBadge} aria-hidden="true">
                        {warningCount}
                      </span>
                    )}
                  </Button>
                )}
                <Button
                  data-testid="refresh-snapshot"
                  className={styles.refreshButton}
                  variant="primary"
                  isDisabled={session.phase === 'loading' || switchingSource !== null}
                  onPress={() => void refreshSnapshot()}
                >
                  <ArrowClockwise aria-hidden="true" weight="bold" />
                  <span>{session.phase === 'loading' ? 'Atualizando…' : 'Atualizar do save'}</span>
                </Button>
              </div>
            </>
          )}
        </header>

        <main className={styles.content}>
          {session.phase === 'loading' &&
            switchingSource === null &&
            !isCollectionWorkspace &&
            workspace !== 'damage' &&
            workspace !== 'demo' && (
              <StatusMessage tone="info" title="Leitura local em andamento">
                A captura anterior foi removida enquanto o Companion atualiza os dados.
              </StatusMessage>
            )}
          {session.phase === 'error' && !isCollectionWorkspace && workspace !== 'damage' && workspace !== 'demo' && (
            <>
              <StatusMessage className={styles.routeStatus} tone="error" title="A leitura não foi concluída">
                {safeSessionError || 'A ponte local não conseguiu ler a captura.'}
              </StatusMessage>
              <div className={styles.emptyActions}>
                <Button variant="secondary" isDisabled={switchingSource !== null} onPress={() => void enterDemo()}>
                  <Flask aria-hidden="true" weight="bold" />
                  Abrir demonstração
                </Button>
              </div>
            </>
          )}
          {sourceError && (
            <StatusMessage className={styles.routeStatus} tone="error" title="Não foi possível trocar a fonte de dados">
              {sourceError}
            </StatusMessage>
          )}

          <div className={styles.demoRoute} hidden={workspace !== 'demo'}>
            <DemoWorkspace isActive={workspace === 'demo'} />
          </div>

          {workspace !== 'demo' &&
            (switchingSource !== null ? (
              <SourceSwitchState target={switchingSource} />
            ) : isCollectionWorkspace && noSnapshot ? (
              <NoSnapshotState
                phase={session.phase}
                error={safeSessionError}
                onRefresh={() => void refreshSnapshot()}
                onOpenHelp={() => setWorkspace('help')}
                onOpenDemo={() => void enterDemo()}
              />
            ) : workspace === 'help' ? (
              <Suspense fallback={<RouteFallback blocks={3} />}>
                <HelpWorkspace onOpenDemo={() => void enterDemo()} onOpenFixed={() => setWorkspace('demo')} />
              </Suspense>
            ) : workspace === 'damage' ? (
              <Suspense fallback={<RouteFallback blocks={2} />}>
                <DamageWorkspace
                  individual={selectedIndividual}
                  snapshot={session.snapshot}
                  controller={damageController}
                  phase={session.phase}
                  error={safeSessionError}
                  returnButtonLabel={
                    damageReturnWorkspace === 'team'
                      ? 'Voltar à equipe'
                      : damageReturnWorkspace === 'pc'
                        ? 'Voltar ao PC'
                        : damageReturnWorkspace === 'guide'
                          ? 'Voltar ao guia'
                          : 'Voltar à ajuda e diagnóstico'
                  }
                  onBack={returnFromDamage}
                  onRefresh={() => void refreshSnapshot()}
                  onSelectIndividual={session.selectIndividual}
                />
              </Suspense>
            ) : workspace === 'guide' ? (
              <Suspense fallback={<RouteFallback blocks={3} />}>
                <GuideWorkspace
                  api={api}
                  packContext={packState.context}
                  playerAvatar={playerAvatar}
                  playerName={playerName}
                  snapshot={session.snapshot}
                  guide={guide}
                  battlePlan={battlePlan}
                  evolutions={evolutions}
                  captures={captures}
                  training={training}
                  outlook={outlook}
                  levelCapInput={levelCapInput}
                  onLevelCapInputChange={setLevelCapInput}
                  respectLevelCap={respectLevelCap}
                  onRespectLevelCapChange={setRespectLevelCap}
                  levelCap={effectiveLevelCap}
                  progress={progress}
                  progressLevelCap={progress.status === 'ready' ? progress.value.levelCap : null}
                  guideTab={guideTab}
                  onGuideTabChange={setGuideTab}
                  loading={session.phase === 'loading'}
                  onRefresh={() => void refreshSnapshot()}
                  onOpenCalculation={openGuideCalculation}
                />
              </Suspense>
            ) : session.snapshot ? (
              <div className={styles.workspaceGrid} data-wide={isWideLayout ? 'true' : 'false'} data-panel={compactPanel}>
                <section className={styles.collectionPane} aria-label={collectionView === 'team' ? 'Equipe' : 'PC'}>
                  <CollectionWorkspace
                    snapshot={session.snapshot}
                    view={collectionView}
                    search={collectionStates[collectionView].search}
                    onSearchChange={(value) =>
                      setCollectionStates((current) => ({
                        ...current,
                        [collectionView]: {...current[collectionView], search: value},
                      }))
                    }
                    boxFilter={collectionStates.pc.boxFilter}
                    onBoxFilterChange={(value) =>
                      setCollectionStates((current) => ({
                        ...current,
                        pc: {...current.pc, boxFilter: value},
                      }))
                    }
                    selectedUuid={session.selectedUuid}
                    onSelect={selectIndividual}
                    onClearFilters={() =>
                      setCollectionStates((current) => ({
                        ...current,
                        [collectionView]: {search: '', boxFilter: null},
                      }))
                    }
                  />
                </section>

                <section className={styles.detailPane} aria-label="Ficha do indivíduo selecionado">
                  {selectedIndividual ? (
                    <IndividualWorkspace
                      individual={selectedIndividual}
                      snapshot={session.snapshot}
                      packContext={packState.context}
                      selectedTab={detailTab}
                      onTabChange={setDetailTab}
                      returnButtonLabel={collectionView === 'team' ? 'Voltar à equipe' : 'Voltar ao PC'}
                      showReturnButton={!isWideLayout}
                      onReturn={returnToCollection}
                      moveSwapPlan={session.moveSwapPlan}
                      onMoveSwapPlanChange={session.updateMoveSwap}
                      onOpenDamage={navigateToDamage}
                    />
                  ) : (
                    <div className={styles.emptyDetail}>
                      <PokeBallMark className={styles.emptyDetailMark} />
                      <p>Selecione um Pokémon</p>
                    </div>
                  )}
                </section>
              </div>
            ) : null)}
        </main>
      </div>

      {(session.snapshot || saveAccounts.state.phase !== 'unavailable' || packState.profiles.length > 0) && (
        <Dialog
          isOpen={isCaptureDialogOpen}
          onOpenChange={(open) => {
            if (
              accountSelectionPendingRef.current ||
              profileSelectionPendingRef.current ||
              packState.selectingProfileId !== null ||
              (saveAccounts.state.phase === 'ready' && saveAccounts.state.selectingAccountId !== null)
            ) {
              return;
            }
            setIsCaptureDialogOpen(open);
          }}
          title="Perfil, conta e captura"
        >
          <CaptureDetails
            snapshot={session.snapshot}
            packState={packState}
            accountState={saveAccounts.state}
            onReloadProfiles={() => void packState.reloadProfiles()}
            onSelectProfile={(profile) => void handleSelectProfile(profile)}
            onReloadAccounts={() => void saveAccounts.reload()}
            onSelectAccount={(account) => {
              accountSelectionPendingRef.current = true;
              void saveAccounts
                .selectAccount(account)
                .then((succeeded) => {
                  if (succeeded) setIsCaptureDialogOpen(false);
                })
                .finally(() => {
                  accountSelectionPendingRef.current = false;
                });
            }}
          />
        </Dialog>
      )}
    </div>
  );
}
