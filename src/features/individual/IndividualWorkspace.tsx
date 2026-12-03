import {useId, useState} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {ArrowLeft, CaretDown, CaretUp} from '@phosphor-icons/react';
import {itemLabel} from '../../domain/catalog-labels';
import {abilityName, dexId, formChipLabel, moveDisplay, natureDisplay, speciesDisplay, titleCaseId} from '../../domain/dex';
import {locationLabel} from '../../domain/location-label';
import {getMoveSwapView, type MoveSwapPlan} from '../../domain/move-swap';
import {formatStat, MAX_EV, MAX_IV, statFill, statValue, summarizeEvs, type StatFact} from '../../domain/stats-format';
import {MovePreparation} from '../damage/MovePreparation';
import type {PlayerIndividual, PlayerSnapshot, PlayerStat} from '../../platform/api';
import {
  Button,
  Disclosure,
  MoveChip,
  MovePpMeta,
  PokeBallMark,
  PokemonArtwork,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  TypeBadge,
  TypeIcon,
  TypeMultiplier,
  ItemIcon,
  MovePicker,
  typeColorVar,
} from '../../ui';
import type {PackContext} from '../../platform/api';
import {attackMultipliers, ALL_TYPES, defensiveMultipliers} from '../../domain/type-chart';
import {potentialDots} from '../../domain/stats-format';
import styles from './IndividualWorkspace.module.css';

export type IndividualWorkspaceTab = 'summary' | 'moves' | 'stats';

export interface IndividualWorkspaceProps {
  individual: PlayerIndividual;
  snapshot: PlayerSnapshot;
  packContext: PackContext;
  selectedTab: IndividualWorkspaceTab;
  onTabChange(tab: IndividualWorkspaceTab): void;
  returnButtonLabel: string;
  onReturn(): void;
  showReturnButton?: boolean;
  moveSwapPlan: MoveSwapPlan;
  onMoveSwapPlanChange(patch: Partial<Pick<MoveSwapPlan, 'slotIndex' | 'candidateMoveId'>>): void;
  onOpenDamage(candidateMoveId: string, slotIndex: number): void;
}

const STAT_ROWS: ReadonlyArray<{key: PlayerStat; label: string}> = [
  {key: 'hp', label: 'HP'},
  {key: 'atk', label: 'Ataque'},
  {key: 'def', label: 'Defesa'},
  {key: 'spa', label: 'At. especial'},
  {key: 'spd', label: 'Def. especial'},
  {key: 'spe', label: 'Velocidade'},
];

type MoveEntry = {id: string; pp?: number | null; ppUps: number | null};

function timestampLabel(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'medium'}).format(timestamp) : value;
}

function MoveTile({move}: {move: MoveEntry}) {
  const display = moveDisplay(move.id);
  return (
    <MoveChip name={display.name} type={display.type} category={display.category} power={display.power} variant="tile">
      <MovePpMeta pp={move.pp} ppUps={move.ppUps} />
    </MoveChip>
  );
}

function MoveGroup({
  title,
  known,
  moves,
  kind,
  picker,
}: {
  title: string;
  known: boolean;
  moves: MoveEntry[];
  kind: 'equipped' | 'learned';
  picker?: ReactNode;
}) {
  const titleId = useId();
  return (
    <section className={styles.moveGroup} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.subheading}>
        {title}
      </h3>
      {known && moves.length > 0 && <span className={styles.moveCount}>{moves.length}</span>}
      {!known ? (
        <p className={styles.listState} role="status">
          Lista de golpes não capturada.
        </p>
      ) : moves.length === 0 ? (
        <p className={styles.listState} role="status">
          Nenhum golpe registrado nesta captura.
        </p>
      ) : picker ? (
        picker
      ) : kind === 'equipped' ? (
        <ul className={styles.tileList}>
          {moves.map((move, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a lista capturada pode repetir golpes; o índice evita chaves duplicadas e a lista é somente leitura
            <li key={`${index}-${move.id}`} data-move-name={moveDisplay(move.id).name}>
              <MoveTile move={move} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className={styles.chipList}>
          {moves.map((move, index) => {
            const display = moveDisplay(move.id);
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: a lista capturada pode repetir golpes; o índice evita chaves duplicadas e a lista é somente leitura
              <li key={`${index}-${move.id}`} data-move-name={display.name}>
                <MoveChip name={display.name} type={display.type} category={display.category} power={display.power} variant="chip" />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function CaptureData({individual, snapshot}: {individual: PlayerIndividual; snapshot: PlayerSnapshot}) {
  const id = useId();
  const warnings = snapshot.warnings;

  return (
    <div className={styles.captureData}>
      <dl className={styles.captureFacts}>
        <div>
          <dt>UUID</dt>
          <dd>
            <code>{individual.uuid}</code>
          </dd>
        </div>
        <div>
          <dt>Localização</dt>
          <dd>{locationLabel(individual.location)}</dd>
        </div>
        <div>
          <dt>Capturada em</dt>
          <dd>{timestampLabel(snapshot.capturedAt)}</dd>
        </div>
      </dl>

      <section className={styles.captureSection} aria-labelledby={`${id}-warnings-title`}>
        <h3 id={`${id}-warnings-title`} className={styles.subheading}>
          Avisos da captura
        </h3>
        {warnings === undefined ? (
          <p className={styles.listState}>Avisos não capturados.</p>
        ) : warnings.length === 0 ? (
          <p className={styles.listState}>Nenhum aviso registrado.</p>
        ) : (
          <ul className={styles.warningList}>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const STAT_LABEL: Record<PlayerStat, string> = Object.fromEntries(STAT_ROWS.map((stat) => [stat.key, stat.label])) as Record<
  PlayerStat,
  string
>;
function StatCell({fact, max, dots}: {fact: StatFact; max: number; dots?: number}) {
  const fill = statFill(fact, max);
  const style = {'--fill': fill ?? 0} as CSSProperties;
  const value = statValue(fact);
  return (
    <td>
      {fill !== null && <span className={styles.statBar} style={style} aria-hidden="true" />}
      {formatStat(fact)}
      {dots !== undefined && (
        <span className={styles.ivDots} role="img" aria-label={`Potencial ${value ?? 'desconhecido'} de ${MAX_IV}`}>
          {[0, 1, 2, 3, 4].map((dot) => (
            <i key={dot} data-on={dot < dots ? 'true' : undefined} />
          ))}
        </span>
      )}
    </td>
  );
}

function NatureLine({plus, minus}: {plus: PlayerStat | null; minus: PlayerStat | null}) {
  if (plus === null || minus === null) return <span className={styles.natureLine}>Neutra</span>;
  return (
    <span className={styles.natureLine}>
      <span className={styles.natureUp}>
        <CaretUp aria-hidden="true" weight="bold" /> {STAT_LABEL[plus]}
      </span>
      <span className={styles.natureDown}>
        <CaretDown aria-hidden="true" weight="bold" /> {STAT_LABEL[minus]}
      </span>
    </span>
  );
}

export function IndividualWorkspace({
  individual,
  snapshot,
  packContext,
  selectedTab,
  onTabChange,
  returnButtonLabel,
  onReturn,
  showReturnButton = true,
  moveSwapPlan,
  onMoveSwapPlanChange,
  onOpenDamage,
}: IndividualWorkspaceProps) {
  const [captureDataExpanded, setCaptureDataExpanded] = useState(false);
  const titleId = useId();
  const panelIds = useId();
  const species = speciesDisplay(individual.speciesId, individual.formId);
  const chipText = formChipLabel(individual.speciesId, individual.formId);
  const formLabel = chipText || (individual.formId === 'unknown' ? 'Desconhecida' : titleCaseId(individual.formId));
  const nature = individual.observed.nature === null ? null : natureDisplay(individual.observed.nature);
  const natureIncreased = nature?.plus ?? null;
  const natureReduced = nature?.minus ?? null;
  const accent = typeColorVar(species.types[0] ?? null);
  const heroStyle = {'--hero-a': accent, '--hero-b': typeColorVar(species.types[1] ?? species.types[0] ?? null)} as CSSProperties;
  const evSummary = summarizeEvs(STAT_ROWS.map((stat) => individual.battleStats.evs[stat.key]));
  const view = getMoveSwapView(individual, moveSwapPlan);
  const planned = moveSwapPlan.individualUuid === individual.uuid;
  const evolutionLine = packContext.evolutionLines[individual.speciesId.replace(/^[^:]+:/, '')] ?? [];
  const defense = defensiveMultipliers(species.types);
  const attack = attackMultipliers(
    individual.equippedMoves.map((move) => {
      const display = moveDisplay(move.id);
      return {type: display.type, power: display.power};
    }),
  );
  let equippedPicker: ReactNode;
  let learnedPicker: ReactNode;
  if (view.status === 'ready') {
    const equippedKeys = new Set(individual.equippedMoves.map((move) => move.id.trim().toLowerCase()));
    const firstIndex = new Map<string, number>();
    for (const candidate of view.candidates) {
      firstIndex.set(
        candidate.id,
        individual.learnedMoves.findIndex((move) => move.id === candidate.id),
      );
    }
    const selectedLearned = planned && moveSwapPlan.candidateMoveId !== null ? firstIndex.get(moveSwapPlan.candidateMoveId) : undefined;
    equippedPicker = (
      <MovePicker
        variant="tile"
        label="Slot equipado para a prévia"
        items={individual.equippedMoves.map((move, index) => {
          const display = moveDisplay(move.id);
          return {
            key: String(index),
            textValue: `Slot ${index + 1} · ${display.name}`,
            name: display.name,
            type: display.type,
            category: display.category,
            power: display.power,
            meta: <MovePpMeta pp={move.pp} ppUps={move.ppUps} />,
          };
        })}
        selectedKey={planned && moveSwapPlan.slotIndex !== null ? String(moveSwapPlan.slotIndex) : null}
        onSelectionChange={(key) => onMoveSwapPlanChange({slotIndex: Number(key)})}
      />
    );
    learnedPicker = (
      <MovePicker
        variant="chip"
        label="Golpe aprendido para a proposta"
        items={individual.learnedMoves.map((move, index) => {
          const display = moveDisplay(move.id);
          const enabled = firstIndex.get(move.id) === index;
          return {
            key: String(index),
            textValue: display.name,
            name: display.name,
            type: display.type,
            category: display.category,
            power: display.power,
            isDisabled: !enabled,
            note: equippedKeys.has(move.id.trim().toLowerCase()) ? 'Equipado' : 'Repetido',
          };
        })}
        selectedKey={selectedLearned === undefined ? null : String(selectedLearned)}
        onSelectionChange={(key) => {
          const move = individual.learnedMoves[Number(key)];
          if (move) onMoveSwapPlanChange({candidateMoveId: move.id});
        }}
      />
    );
  }

  return (
    <aside className={styles.workspace} data-testid="individual-details" aria-labelledby={titleId}>
      {showReturnButton && (
        <Button className={styles.returnButton} variant="quiet" onPress={onReturn}>
          <ArrowLeft aria-hidden="true" weight="bold" />
          {returnButtonLabel}
        </Button>
      )}

      <header className={styles.hero} style={heroStyle}>
        <PokeBallMark className={styles.heroMark} />
        <PokemonArtwork
          key={individual.uuid}
          className={styles.heroArtwork}
          speciesId={individual.speciesId}
          formId={individual.formId}
          shiny={individual.shiny === true}
          variant="detail"
        />
        <div className={styles.identity}>
          <h2 className={styles.name} id={titleId} tabIndex={-1}>
            {species.name}
          </h2>
          {species.types.length > 0 && (
            <div className={styles.identityTypes}>
              {species.types.map((type) => (
                <TypeBadge key={type} type={type} />
              ))}
            </div>
          )}
          <div className={styles.identityChips}>
            <span className={styles.chip}>{individual.level === null ? 'Nv. ?' : `Nv. ${individual.level}`}</span>
            <span className={styles.chip}>{locationLabel(individual.location)}</span>
            {chipText && <span className={styles.formChip}>{chipText}</span>}
          </div>
        </div>
      </header>

      <Tabs
        className={styles.tabs}
        selectedKey={selectedTab}
        onSelectionChange={(key) => {
          if (key === 'summary' || key === 'moves' || key === 'stats') onTabChange(key);
        }}
      >
        <TabList aria-label="Seções do indivíduo">
          <Tab id="summary">Resumo</Tab>
          <Tab id="moves">Golpes</Tab>
          <Tab id="stats">Atributos</Tab>
        </TabList>
        <TabPanels>
          <TabPanel id="summary">
            <dl className={styles.summaryFacts}>
              <div>
                <dt>Natureza</dt>
                <dd>
                  {nature === null ? (
                    'Não capturado'
                  ) : (
                    <>
                      {nature.name}
                      <NatureLine plus={nature.plus} minus={nature.minus} />
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt>Habilidade</dt>
                <dd>{individual.observed.ability === null ? 'Não capturado' : abilityName(individual.observed.ability)}</dd>
              </div>
              <div>
                <dt>Item</dt>
                <dd className={styles.itemFact}>
                  {individual.observed.heldItem !== null && <ItemIcon itemDexId={dexId(individual.observed.heldItem)} />}
                  {individual.observed.heldItem === null ? 'Não registrado no save' : itemLabel(individual.observed.heldItem)}
                </dd>
              </div>
              <div>
                <dt>Forma</dt>
                <dd>{formLabel}</dd>
              </div>
            </dl>
            {evolutionLine.length > 1 && (
              <section className={styles.evolutionLine} aria-label="Linha evolutiva">
                {evolutionLine.map((stage, index) => {
                  const stageSpecies = speciesDisplay(stage.speciesId, 'normal');
                  const current = stage.speciesId === individual.speciesId;
                  return (
                    <div
                      key={`${stage.speciesId}-${stage.level ?? stage.itemId ?? 'x'}`}
                      className={styles.evoStage}
                      data-current={current ? 'true' : undefined}
                    >
                      {index > 0 && (
                        <span className={styles.evoLink}>
                          {stage.itemId !== null ? (
                            <ItemIcon itemDexId={dexId(stage.itemId)} />
                          ) : (
                            <b>{stage.level === null ? '—' : stage.level}</b>
                          )}
                        </span>
                      )}
                      <span className={styles.evoArt}>
                        <PokemonArtwork speciesId={stage.speciesId} formId="normal" variant="fill" />
                      </span>
                      <span>{stageSpecies.name}</span>
                    </div>
                  );
                })}
              </section>
            )}
            <section className={styles.inUse} aria-labelledby={`${panelIds}-in-use-title`}>
              <h3 id={`${panelIds}-in-use-title`} className={styles.subheading}>
                Em uso
              </h3>
              {!individual.equippedMovesKnown ? (
                <p className={styles.listState}>Lista de golpes não capturada.</p>
              ) : individual.equippedMoves.length === 0 ? (
                <p className={styles.listState}>Nenhum golpe registrado nesta captura.</p>
              ) : (
                <ul className={styles.chipList}>
                  {individual.equippedMoves.map((move, index) => {
                    const display = moveDisplay(move.id);
                    return (
                      // biome-ignore lint/suspicious/noArrayIndexKey: a lista capturada pode repetir golpes; o índice evita chaves duplicadas e a lista é somente leitura
                      <li key={`${index}-${move.id}`}>
                        <MoveChip name={display.name} type={display.type} category={display.category} variant="chip" />
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </TabPanel>
          <TabPanel id="moves">
            <section className={styles.movesContent} aria-labelledby={`${panelIds}-moves-title`}>
              <h3 id={`${panelIds}-moves-title`} className={styles.visuallyHidden}>
                Golpes
              </h3>
              <div className={styles.moveGroups}>
                <MoveGroup
                  title="Golpes equipados"
                  known={individual.equippedMovesKnown}
                  moves={individual.equippedMoves}
                  kind="equipped"
                  picker={equippedPicker}
                />
                <MoveGroup
                  title="Golpes aprendidos"
                  known={individual.learnedMovesKnown}
                  moves={individual.learnedMoves}
                  kind="learned"
                  picker={learnedPicker}
                />
              </div>
              <MovePreparation individual={individual} plan={moveSwapPlan} onOpenDamage={onOpenDamage} />
            </section>
          </TabPanel>
          <TabPanel id="stats">
            <section className={styles.statsContent} aria-labelledby={`${panelIds}-attributes-title`}>
              <h3 id={`${panelIds}-attributes-title`} className={styles.visuallyHidden}>
                Atributos
              </h3>
              <div className={styles.evSummary}>
                <span>{evSummary.text}</span>
                {evSummary.fill !== null && (
                  <span className={styles.evTrack} style={{'--fill': evSummary.fill} as CSSProperties} aria-hidden="true" />
                )}
              </div>
              {/* biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa de foco por teclado para ser rolada sem mouse (WCAG 2.1.1) */}
              <section className={styles.attributeTableScroll} aria-label="Atributos registrados" tabIndex={0}>
                <table className={styles.attributeTable}>
                  <caption className={styles.visuallyHidden}>
                    Valores capturados de potencial, treino especial e pontos de treino por atributo.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Atributo</th>
                      <th scope="col">Potencial</th>
                      <th scope="col">Treino especial</th>
                      <th scope="col">Pontos de treino</th>
                    </tr>
                  </thead>
                  <tbody>
                    {STAT_ROWS.map((stat) => (
                      <tr key={stat.key}>
                        <th scope="row">
                          {stat.label}
                          {natureIncreased === stat.key && (
                            <>
                              <CaretUp className={styles.natureUp} aria-hidden="true" weight="bold" />
                              <span className={styles.visuallyHidden}>(aumentado pela natureza)</span>
                            </>
                          )}
                          {natureReduced === stat.key && (
                            <>
                              <CaretDown className={styles.natureDown} aria-hidden="true" weight="bold" />
                              <span className={styles.visuallyHidden}>(reduzido pela natureza)</span>
                            </>
                          )}
                        </th>
                        <StatCell
                          fact={individual.battleStats.ivs[stat.key]}
                          max={MAX_IV}
                          dots={potentialDots(statValue(individual.battleStats.ivs[stat.key]))}
                        />
                        <StatCell fact={individual.battleStats.hyperTrainedIvs[stat.key]} max={MAX_IV} />
                        <StatCell fact={individual.battleStats.evs[stat.key]} max={MAX_EV} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              <div className={styles.typeGrids}>
                <section aria-label="Tipos que recebe" data-kind="defense">
                  <h4>Recebe</h4>
                  <div className={styles.typeGrid}>
                    {ALL_TYPES.map((type) => (
                      <span key={type} data-factor={defense[type] === 1 ? undefined : defense[type]}>
                        <TypeIcon type={type} label={type} />
                        <TypeMultiplier value={defense[type] as 0 | 0.25 | 0.5 | 1 | 2 | 4} />
                      </span>
                    ))}
                  </div>
                </section>
                <section aria-label="Tipos que causa" data-kind="attack">
                  <h4>Causa</h4>
                  <div className={styles.typeGrid}>
                    {ALL_TYPES.map((type) => (
                      <span key={type} data-factor={attack[type] === 1 ? undefined : attack[type]}>
                        <TypeIcon type={type} label={type} />
                        <TypeMultiplier value={attack[type] as 0 | 0.25 | 0.5 | 1 | 2 | 4} />
                      </span>
                    ))}
                  </div>
                </section>
              </div>
            </section>
          </TabPanel>
        </TabPanels>
      </Tabs>

      <Disclosure
        className={styles.captureDisclosure}
        title="Dados da captura"
        isExpanded={captureDataExpanded}
        onExpandedChange={setCaptureDataExpanded}
      >
        <CaptureData individual={individual} snapshot={snapshot} />
      </Disclosure>
    </aside>
  );
}
