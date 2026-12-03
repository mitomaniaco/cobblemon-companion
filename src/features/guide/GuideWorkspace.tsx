import {lazy, Suspense, useEffect, useMemo, useState} from 'react';
import type {ReactNode} from 'react';
import {speciesDisplay} from '../../domain/dex';
import type {CompanionApi, GuideResult, GuideTeamMember, PackContext, PlayerIndividual, PlayerSnapshot} from '../../platform/api';
import {Button, Disclosure, PokeBallMark, StatusMessage} from '../../ui';
import type {GuideProgressState} from './useGuideProgress';
import {
  guideCapExcluded,
  guideCapWarnings,
  guideTeamChanges,
  type GuideCapWarning,
  type GuideTab,
  type GuideTeamChanges,
  type GuideToolStatus,
} from './guide-model';
import type {GuideController} from './useGuide';
import type {BattlePlanController} from './useBattlePlan';
import {BattlePlanSection} from './BattlePlanSection';
import {CaptureView} from './CaptureView';
import type {CapturePlanController} from './useCapturePlan';
import {GrowthView} from './GrowthView';
import type {EvolutionPlanController} from './useEvolutionPlan';
import type {TrainingPlanController} from './useTrainingPlan';
import type {TeamOutlookController} from './useTeamOutlook';
import {guideToolStatuses} from './tool-status';
import {MatchupSkeleton} from './MatchupSkeleton';
import {ToolFrame} from './ToolFrame';
import {TrainerCard, type CardNotices} from './TrainerCard';
import type {Campaign} from './campaign-model';
import styles from './GuideWorkspace.module.css';

const MatchupView = lazy(() => import('./MatchupView').then((module) => ({default: module.MatchupView})));

const NOTICE_DURATION_MS = 4000;

export interface GuideWorkspaceProps {
  packContext: PackContext;
  snapshot: PlayerSnapshot | null;
  guide: GuideController;
  /** Fase da leitura do save, para desabilitar o botão durante a atualização. */
  loading: boolean;
  onRefresh(): void;
  onOpenCalculation(uuid: string, move: GuideTeamMember['moves'][number]): void;
  battlePlan: BattlePlanController;
  evolutions: EvolutionPlanController;
  captures: CapturePlanController;
  training: TrainingPlanController;
  outlook: TeamOutlookController;
  /** Level cap digitado (compartilhado por Evoluções e Treino); vazio usa o padrão do progresso quando disponível. */
  levelCapInput: string;
  onLevelCapInputChange(value: string): void;
  respectLevelCap: boolean;
  onRespectLevelCapChange(value: boolean): void;
  /** Cap efetivo já estabilizado (manual tem precedência sobre o padrão do progresso). */
  levelCap: number | null;
  progress: GuideProgressState;
  progressLevelCap: number | null;
  /** Aba ativa do resultado do guia; fica no app para sobreviver à ida ao Dano e à volta. */
  guideTab: GuideTab;
  onGuideTabChange(tab: GuideTab): void;
  api: () => CompanionApi;
  /** Nome da conta selecionada, já sem dados sensíveis; nulo sem conta. */
  playerName: string | null;
  /** Skin do jogador como data URL; nulo mostra a Poké Ball. */
  playerAvatar: string | null;
}

type Lookup = {
  individuals: ReadonlyMap<string, PlayerIndividual>;
  opponents: ReadonlyMap<string, GuideResult['opponents'][number]>;
};

function individualName(lookup: Lookup, uuid: string): string {
  const individual = lookup.individuals.get(uuid);
  return individual ? speciesDisplay(individual.speciesId, individual.formId).name : 'Indivíduo não encontrado na captura';
}

function Toast({id, text, onDismiss}: {id: number; text: string; onDismiss(id: number): void}) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(id), NOTICE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [id, onDismiss]);
  return (
    <div className={styles.toast} role="status" aria-live="polite">
      {text}
    </div>
  );
}

function GuideNotices({
  result,
  snapshot,
  lookup,
  stale,
  levelCap,
  capExcluded,
  capWarnings,
  teamChanges,
}: {
  result: GuideResult;
  snapshot: PlayerSnapshot;
  lookup: Lookup;
  stale: boolean;
  levelCap: number | null;
  capExcluded: GuideResult['excluded'];
  capWarnings: GuideCapWarning[];
  teamChanges: GuideTeamChanges | null;
}) {
  const [infoExpanded, setInfoExpanded] = useState(false);

  return (
    <div className={styles.result} data-stale={stale ? 'true' : undefined} aria-busy={stale}>
      <p className={styles.resultSummary}>
        Time de {result.team.length} contra {result.opponents.length} adversários de referência (nível {result.referenceLevel}).
      </p>
      {capExcluded.length > 0 && (
        <section className={styles.capExcluded} aria-label="Excluídos pelo level cap">
          <h3 className={styles.sectionTitle}>Fora do time pelo level cap</h3>
          <ul>
            {capExcluded.map((entry) => (
              <li key={entry.uuid}>
                <strong>{individualName(lookup, entry.uuid)}</strong>: {entry.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {capWarnings.length > 0 && (
        <section className={styles.capExcluded} aria-label="Acima do level cap" data-kind="warning">
          <h3 className={styles.sectionTitle}>Acima do level cap ({levelCap})</h3>
          <p className={styles.muted}>Qualquer Pokémon da party acima do cap impede a luta contra o treinador, mesmo fora do time.</p>
          <ul>
            {capWarnings.map((warning) => (
              <li key={warning.uuid}>
                <strong>{individualName(lookup, warning.uuid)}</strong>: {warning.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      {teamChanges && (teamChanges.left.length > 0 || teamChanges.entered.length > 0) && (
        <StatusMessage tone="info" title="O time mudou desde a última montagem">
          <ul>
            {teamChanges.left.map((change) => (
              <li key={`left-${change.uuid}`}>
                Saiu {individualName(lookup, change.uuid)}: {change.reason}
              </li>
            ))}
            {teamChanges.entered.map((uuid) => (
              <li key={`entered-${uuid}`}>Entrou {individualName(lookup, uuid)}</li>
            ))}
          </ul>
        </StatusMessage>
      )}

      <Disclosure headingLevel={3} title="Exclusões, hipóteses e limites" isExpanded={infoExpanded} onExpandedChange={setInfoExpanded}>
        <div className={styles.infoBody}>
          <section aria-label="Excluídos">
            <h4 className={styles.detailsTitle}>Excluídos</h4>
            {result.excluded.length === 0 ? (
              <p className={styles.muted}>Nenhum indivíduo foi excluído.</p>
            ) : (
              <ul>
                {result.excluded.map((entry) => (
                  <li key={entry.uuid}>
                    <strong>{individualName(lookup, entry.uuid)}</strong>: {entry.reason}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-label="Hipóteses">
            <h4 className={styles.detailsTitle}>Hipóteses</h4>
            <ul>
              {result.assumptions.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </section>
          <section aria-label="Limites">
            <h4 className={styles.detailsTitle}>Limites</h4>
            <ul>
              {result.limits.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </section>
          <p className={styles.muted}>Captura de {snapshot.worldName}.</p>
        </div>
      </Disclosure>
    </div>
  );
}

function Notes({assumptions, limits}: {assumptions: string[]; limits: string[]}) {
  return (
    <div className={styles.infoBody}>
      <section aria-label="Hipóteses do cálculo">
        <h4 className={styles.detailsTitle}>Hipóteses</h4>
        <ul>
          {assumptions.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </section>
      <section aria-label="Limites do cálculo">
        <h4 className={styles.detailsTitle}>Limites</h4>
        <ul>
          {limits.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Corpo da ferramenta ativa dentro do Trainer Card: a seção do cálculo na moldura comum. */
function buildToolBody({
  tool,
  status,
  planIndividualName,
  hasTeam,
  battlePlan,
  evolutions,
  training,
  outlook,
  captures,
  api,
  result,
  individuals,
  captureFocus,
  onRefresh,
  loading,
}: {
  tool: GuideTab;
  status: GuideToolStatus;
  planIndividualName(uuid: string, fallbackSpeciesId: string): string;
  hasTeam: boolean;
  battlePlan: BattlePlanController;
  evolutions: EvolutionPlanController;
  training: TrainingPlanController;
  outlook: TeamOutlookController;
  captures: CapturePlanController;
  api: () => CompanionApi;
  result: GuideResult;
  individuals: ReadonlyMap<string, PlayerIndividual>;
  captureFocus: string | null;
  onRefresh(): void;
  loading: boolean;
}): ReactNode {
  const chips = status.badge ? [{tone: status.badge.tone, text: status.subtitle}] : [];
  const frame = (
    title: string,
    controller: {phase: string; request(): void; result: {assumptions: string[]; limits: string[]} | null},
    section: ReactNode,
  ) => (
    <ToolFrame
      title={title}
      chips={chips}
      onRecalculate={controller.request}
      recalculating={controller.phase === 'building'}
      notes={controller.result ? <Notes assumptions={controller.result.assumptions} limits={controller.result.limits} /> : undefined}
    >
      {section}
    </ToolFrame>
  );
  switch (tool) {
    case 'moves':
      return (
        <Suspense fallback={<MatchupSkeleton />}>
          <MatchupView api={api} result={result} individuals={individuals} />
        </Suspense>
      );
    case 'battle':
      return frame(
        'Plano de batalha',
        battlePlan,
        <BattlePlanSection plan={battlePlan} individualName={planIndividualName} hasTeam={hasTeam} />,
      );
    case 'growth':
      return (
        <GrowthView
          outlook={outlook}
          evolutions={evolutions}
          training={training}
          individuals={individuals}
          onRefresh={onRefresh}
          loading={loading}
        />
      );
    case 'captures':
      return (
        <CaptureView
          captures={captures}
          opponents={
            captures.result?.opponents ??
            result.opponents.map((opponent) => ({id: opponent.id, speciesId: opponent.speciesId, level: opponent.level}))
          }
          focusOpponentId={captureFocus}
        />
      );
    case 'team':
      return null;
  }
}

export function GuideWorkspace({
  packContext,
  snapshot,
  guide,
  battlePlan,
  evolutions,
  captures,
  training,
  outlook,
  levelCapInput,
  onLevelCapInputChange,
  respectLevelCap,
  onRespectLevelCapChange,
  levelCap,
  progress,
  progressLevelCap,
  guideTab,
  onGuideTabChange,
  loading,
  api,
  playerName,
  playerAvatar,
  onRefresh,
  onOpenCalculation,
}: GuideWorkspaceProps) {
  // Treinador e campanha são gerenciados pelo TrainerCard
  const lookup = useMemo<Lookup>(
    () => ({
      individuals: new Map((snapshot?.individuals ?? []).map((individual) => [individual.uuid, individual])),
      opponents: new Map((guide.result?.opponents ?? []).map((opponent) => [opponent.id, opponent])),
    }),
    [snapshot, guide.result],
  );
  const planIndividualName = (uuid: string, fallbackSpeciesId: string) => {
    const individual = lookup.individuals.get(uuid);
    return speciesDisplay(individual?.speciesId ?? fallbackSpeciesId, individual?.formId ?? 'normal').name;
  };
  const {dismissNotice, notice} = guide;

  const building = guide.phase === 'building';

  const result = guide.result;
  const hasTeam = (result?.team.length ?? 0) > 0;
  const [captureFocus, setCaptureFocus] = useState<string | null>(null);
  const openCaptures = (opponentId: string | null) => {
    setCaptureFocus(opponentId);
    onGuideTabChange('captures');
  };
  const toolStatus = guideToolStatuses({
    result,
    outlook: outlook.result,
    evolutions: evolutions.result,
    training: training.result,
    captures: captures.result,
  });
  // Sem resultado, ou com a ferramenta bloqueada (ex.: plano de batalha no PvE), o cartão volta para a equipe.
  const activeTool: GuideTab = result === null || toolStatus[guideTab].disabledReason !== undefined ? 'team' : guideTab;
  const toolBody = result
    ? buildToolBody({
        tool: activeTool,
        status: toolStatus[activeTool],
        planIndividualName,
        hasTeam,
        battlePlan,
        evolutions,
        training,
        outlook,
        captures,
        api,
        result,
        individuals: lookup.individuals,
        captureFocus,
        onRefresh,
        loading,
      })
    : null;

  // Cada ferramenta calcula ao abrir a aba, uma vez por resultado do guia (o controlador volta a `idle` quando o guia muda).
  const controller = activeTool === 'battle' ? battlePlan : activeTool === 'captures' ? captures : activeTool === 'team' ? outlook : null;
  const hasInput = activeTool === 'battle' ? result?.goal.kind === 'trainer' : true;
  const shouldRequest =
    snapshot !== null &&
    controller !== null &&
    !building &&
    (activeTool === 'team' ? guide.mode === 'pve' : hasTeam) &&
    hasInput &&
    controller.phase === 'idle';
  const request = controller?.request;
  useEffect(() => {
    if (shouldRequest && request) request();
  }, [shouldRequest, request]);

  // "Evoluir e treinar" pede a perspectiva primeiro e só depois evoluções e treino, para os dois usarem os mesmos seis.
  const outlookNeeded = snapshot !== null && activeTool === 'growth' && !building && outlook.phase === 'idle';
  const outlookRequest = outlook.request;
  useEffect(() => {
    if (outlookNeeded) outlookRequest();
  }, [outlookNeeded, outlookRequest]);
  const growthReady = activeTool === 'growth' && outlook.phase === 'ready' && outlook.result !== null;
  const evolutionNeeded = growthReady && evolutions.phase === 'idle';
  const evolutionRequest = evolutions.request;
  useEffect(() => {
    if (evolutionNeeded) evolutionRequest();
  }, [evolutionNeeded, evolutionRequest]);
  const trainingNeeded = growthReady && training.phase === 'idle';
  const trainingRequest = training.request;
  useEffect(() => {
    if (trainingNeeded) trainingRequest();
  }, [trainingNeeded, trainingRequest]);

  const capExcluded = result ? guideCapExcluded(result.excluded) : [];
  const capWarnings =
    result && snapshot ? guideCapWarnings({goal: result.goal, team: result.team, individuals: snapshot.individuals, levelCap}) : [];
  const teamChanges = result ? guideTeamChanges(guide.previousResult, result) : null;
  const teamChanged = teamChanges !== null && (teamChanges.left.length > 0 || teamChanges.entered.length > 0);
  const trainersFailed = snapshot !== null && guide.mode === 'trainer' && guide.trainers.status === 'failed';
  const guideFailed = snapshot !== null && guide.phase === 'error';
  const warnCount = capExcluded.length + capWarnings.length + (teamChanged ? 1 : 0) + (trainersFailed ? 1 : 0);
  const infoCount =
    snapshot === null
      ? 0
      : (guide.nextGoal?.status === 'failed' ? 1 : 0) + (guide.goal === null ? 1 : 0) + (guide.phase === 'canceled' ? 1 : 0);
  const alertCount = (snapshot === null ? 1 : 0) + (guideFailed ? 1 : 0);
  const noticeTone: CardNotices['tone'] = alertCount > 0 ? 'alert' : warnCount > 0 ? 'warn' : 'neutral';

  const noticesBody = (
    <div className={styles.notices}>
      {!snapshot ? (
        <div className={styles.empty}>
          <PokeBallMark className={styles.emptyMark} />
          <p>Atualize do save para montar o time.</p>
          <Button variant="primary" isDisabled={loading} onPress={onRefresh}>
            {loading ? 'Atualizando…' : 'Atualizar do save'}
          </Button>
        </div>
      ) : (
        <>
          {guide.mode === 'trainer' && guide.trainers.status === 'failed' && (
            <StatusMessage tone="warning" title="Lista de treinadores indisponível">
              {guide.trainers.error}
            </StatusMessage>
          )}
          {guide.nextGoal?.status === 'failed' && <p className={styles.muted}>Sem sugestão de objetivo: {guide.nextGoal.error}</p>}

          {guide.goal === null && <StatusMessage tone="info">Escolha um líder ou treinador para montar o time.</StatusMessage>}
          {guide.phase === 'error' && (
            <StatusMessage tone="error" title="O guia não foi montado">
              {guide.error}
            </StatusMessage>
          )}
          {guide.phase === 'canceled' && (
            <StatusMessage tone="info">Montagem cancelada. Use “Montar de novo” para tentar outra vez.</StatusMessage>
          )}

          {result && (
            <GuideNotices
              result={result}
              snapshot={snapshot}
              lookup={lookup}
              stale={building}
              levelCap={levelCap}
              capExcluded={capExcluded}
              capWarnings={capWarnings}
              teamChanges={teamChanges}
            />
          )}
        </>
      )}
    </div>
  );

  return (
    <section className={styles.workspace} aria-label="Guia">
      {notice && <Toast key={notice.id} id={notice.id} text={notice.text} onDismiss={dismissNotice} />}
      <div className={styles.stage}>
        <TrainerCard
          api={api}
          pack={packContext.pack}
          packIcon={packContext.iconDataUrl}
          campaign={packContext.campaign as unknown as Campaign}
          progress={progress}
          nextGoal={guide.nextGoal?.status === 'ready' ? guide.nextGoal.value : null}
          guide={guide}
          playerName={playerName}
          playerAvatar={playerAvatar}
          individuals={lookup.individuals}
          onOpenCalculation={onOpenCalculation}
          demoWorldName={snapshot?.demo === true ? snapshot.worldName : null}
          levelCapInput={levelCapInput}
          onLevelCapInputChange={onLevelCapInputChange}
          respectLevelCap={respectLevelCap}
          onRespectLevelCapChange={onRespectLevelCapChange}
          levelCap={levelCap}
          progressLevelCap={progressLevelCap}
          outlook={outlook}
          captures={captures.result}
          loading={loading}
          onRefresh={onRefresh}
          onOpenCaptures={openCaptures}
          tool={activeTool}
          onToolChange={onGuideTabChange}
          toolBody={toolBody}
          toolStatus={toolStatus}
          notices={{
            count: warnCount + infoCount + alertCount,
            tone: noticeTone,
            body: noticesBody,
            building: building && snapshot !== null,
          }}
        />
      </div>
    </section>
  );
}
