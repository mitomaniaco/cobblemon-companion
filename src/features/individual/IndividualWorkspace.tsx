import {useId, useState} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {ArrowLeft, ArrowsLeftRight, CaretDown, CaretUp, Clock, GlobeHemisphereWest, Heart, Package, Sword} from '@phosphor-icons/react';
import {itemLabel} from '../../domain/catalog-labels';
import {abilityName, dexId, formChipLabel, moveDisplay, natureDisplay, speciesBaseStats, speciesDisplay} from '../../domain/dex';
import {locationLabel} from '../../domain/location-label';
import {getMoveSwapView, type MoveSwapPlan} from '../../domain/move-swap';
import {movePowerLabel} from '../../domain/move-power';
import {computedStat, MAX_IV, potentialDots, statValue, summarizeEvs} from '../../domain/stats-format';
import {attackMultipliers, ALL_TYPES, defensiveMultipliers} from '../../domain/type-chart';
import {MovePreparation} from '../damage/MovePreparation';
import type {PackContext, PlayerIndividual, PlayerSnapshot, PlayerStat} from '../../platform/api';
import {
  Button,
  Dialog,
  ItemIcon,
  KeywordText,
  MoveChip,
  MoveMeta,
  MovePicker,
  MovePpMeta,
  PokemonArtwork,
  RichTip,
  TypeBadge,
  TypeIcon,
  TypeMultiplier,
  typeColorVar,
} from '../../ui';
import styles from './IndividualWorkspace.module.css';
import {typeGridTone} from './type-grid';

export interface IndividualWorkspaceProps {
  individual: PlayerIndividual;
  snapshot: PlayerSnapshot;
  packContext: PackContext;
  returnButtonLabel: string;
  onReturn(): void;
  showReturnButton?: boolean;
  moveSwapPlan: MoveSwapPlan;
  onMoveSwapPlanChange(patch: Partial<Pick<MoveSwapPlan, 'slotIndex' | 'candidateMoveId'>>): void;
  onOpenDamage(candidateMoveId: string, slotIndex: number): void;
}

const STAT_ROWS: ReadonlyArray<{key: PlayerStat; label: string; color: string}> = [
  {key: 'hp', label: 'HP', color: '--type-grass'},
  {key: 'atk', label: 'Ataque', color: '--type-fire'},
  {key: 'def', label: 'Defesa', color: '--type-electric'},
  {key: 'spa', label: 'At. especial', color: '--type-water'},
  {key: 'spd', label: 'Def. especial', color: '--type-flying'},
  {key: 'spe', label: 'Velocidade', color: '--type-psychic'},
];

const STAT_LABEL: Record<PlayerStat, string> = Object.fromEntries(STAT_ROWS.map((stat) => [stat.key, stat.label])) as Record<
  PlayerStat,
  string
>;

function moveFacts(moveId: string, texts: PackContext['texts']) {
  const moves = texts.moves;
  const key = dexId(moveId);
  return Object.hasOwn(moves, key) ? moves[key] : null;
}

function abilityFacts(abilityId: string | null, texts: PackContext['texts']) {
  if (abilityId === null) return null;
  const abilities = texts.abilities;
  const key = dexId(abilityId);
  return Object.hasOwn(abilities, key) ? abilities[key] : null;
}

function StatRow({
  stat,
  value,
  fill,
  dots,
  potential,
  ev,
  nature,
}: {
  stat: {key: PlayerStat; label: string; color: string};
  value: number | null;
  fill: number | null;
  dots: number;
  potential: number | null;
  ev: number | null;
  nature: 'up' | 'down' | null;
}) {
  return (
    <div
      className={styles.statRow}
      data-stat={stat.key}
      data-value={value ?? 'unknown'}
      data-iv={potential ?? 'unknown'}
      data-ev={ev ?? 'unknown'}
      style={{'--bar': `var(${stat.color})`} as CSSProperties}
    >
      <span className={styles.statLabel}>
        {stat.label}
        {nature === 'up' && <CaretUp weight="bold" aria-label="aumentado pela natureza" />}
        {nature === 'down' && <CaretDown weight="bold" aria-label="reduzido pela natureza" />}
      </span>
      <span className={styles.statBar}>{fill !== null && <i style={{'--fill': fill} as CSSProperties} />}</span>
      <b>{value ?? '—'}</b>
      <span
        className={styles.potential}
        role="img"
        aria-label={`Potencial ${potential ?? 'desconhecido'} de ${MAX_IV}`}
        data-tooltip={`Potencial ${potential ?? 'desconhecido'} de ${MAX_IV}`}
      >
        {[0, 1, 2, 3, 4].map((dot) => (
          <i key={dot} data-on={dot < dots ? 'true' : undefined} />
        ))}
      </span>
    </div>
  );
}

function TypeGrid({kind, factors}: {kind: 'defense' | 'attack'; factors: Record<string, number>}) {
  return (
    <section className={styles.typeGridBox} aria-label={kind === 'defense' ? 'Tipos que recebe' : 'Tipos que causa'} data-kind={kind}>
      <h4>{kind === 'defense' ? 'Recebe' : 'Causa'}</h4>
      <div className={styles.typeGrid}>
        {ALL_TYPES.map((type) => {
          const factor = factors[type] ?? 1;
          return (
            <span
              key={type}
              data-factor={factor === 1 ? undefined : factor}
              data-tone={factor === 1 ? undefined : typeGridTone(kind, factor)}
            >
              <TypeIcon type={type} label={type} />
              {factor !== 1 && <TypeMultiplier value={factor as 0 | 0.25 | 0.5 | 2 | 4} />}
            </span>
          );
        })}
      </div>
    </section>
  );
}

/** Ícone e dica da condição de evolução quando não há nível nem item (amizade, horário, bioma, golpe, troca). */
function EvolutionCondition({condition}: {condition: string}) {
  const info =
    condition === 'amizade'
      ? {label: 'Evolui por amizade', Icon: Heart}
      : condition === 'horário'
        ? {label: 'Evolui em certo horário', Icon: Clock}
        : condition === 'bioma'
          ? {label: 'Evolui em certo bioma', Icon: GlobeHemisphereWest}
          : condition === 'golpe'
            ? {label: 'Evolui sabendo um golpe', Icon: Sword}
            : condition === 'troca'
              ? {label: 'Evolui por troca', Icon: ArrowsLeftRight}
              : {label: 'Evolui com um item', Icon: Package};
  return (
    <span className={styles.evoCondition} data-tooltip={info.label} aria-label={info.label} role="img">
      <info.Icon weight="bold" aria-hidden="true" />
    </span>
  );
}

export function IndividualWorkspace({
  individual,
  packContext,
  returnButtonLabel,
  onReturn,
  showReturnButton = true,
  moveSwapPlan,
  onMoveSwapPlanChange,
  onOpenDamage,
}: IndividualWorkspaceProps) {
  const titleId = useId();
  const [swapOpen, setSwapOpen] = useState(false);
  const species = speciesDisplay(individual.speciesId, individual.formId);
  const chipText = formChipLabel(individual.speciesId, individual.formId);
  const nature = individual.observed.nature === null ? null : natureDisplay(individual.observed.nature);
  const naturePlus = nature && nature.plus !== nature.minus ? nature.plus : null;
  const natureMinus = nature && nature.plus !== nature.minus ? nature.minus : null;
  const ability = individual.observed.ability;
  const abilityText = abilityFacts(ability, packContext.texts);
  const heldItem = individual.observed.heldItem;
  const placeLabel =
    individual.location.container === 'pc'
      ? `${individual.location.boxName ?? `Caixa ${individual.location.box + 1}`} · slot ${individual.location.slot + 1}`
      : locationLabel(individual.location);
  const view = getMoveSwapView(individual, moveSwapPlan);
  const planned = moveSwapPlan.individualUuid === individual.uuid;
  const evolutionSlug = individual.speciesId.replace(/^[^:]+:/, '');
  const evolutionLine = packContext.evolutionLines[evolutionSlug] ?? [];
  const evolutionBranches = packContext.evolutionBranches[evolutionSlug] ?? [];
  const defense = defensiveMultipliers(species.types);
  const attack = attackMultipliers(
    individual.equippedMoves.map((move) => {
      const display = moveDisplay(move.id);
      return {type: display.type, power: display.power};
    }),
  );
  const evSummary = summarizeEvs(STAT_ROWS.map((stat) => individual.battleStats.evs[stat.key]));
  const baseStats = speciesBaseStats(individual.speciesId, individual.formId);
  const statScale = 200;
  const bandStyle = {
    '--c1': typeColorVar(species.types[0] ?? null),
    '--c2': typeColorVar(species.types[1] ?? species.types[0] ?? null),
  } as CSSProperties;
  const extraLearned = individual.learnedMoves.slice(2);
  const extraNames = extraLearned.map((move) => moveDisplay(move.id).name).join(', ');

  let equippedPicker: ReactNode = null;
  let learnedPicker: ReactNode = null;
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

      <section className={styles.sheet} data-screen="ficha">
        <header className={styles.band} style={bandStyle}>
          <span className={styles.bandArt}>
            <PokemonArtwork
              key={individual.uuid}
              speciesId={individual.speciesId}
              formId={individual.formId}
              shiny={individual.shiny === true}
              variant="fill"
            />
          </span>
          <div className={styles.bandMain}>
            <h2 id={titleId} tabIndex={-1} data-pokemon-name>
              {species.name}
            </h2>
            <div className={styles.bandTypes}>
              {species.types.map((type) => (
                <TypeBadge key={type} type={type} />
              ))}
              <span className={styles.pill}>Nv. {individual.level ?? '?'}</span>
              {chipText && <span className={styles.pill}>{chipText}</span>}
              <span className={styles.pill}>{placeLabel}</span>
              {equippedPicker !== null && learnedPicker !== null && (
                <Button variant="quiet" className={styles.swapButton} onPress={() => setSwapOpen(true)}>
                  Trocar golpe
                </Button>
              )}
            </div>
            <div className={styles.bandFacts}>
              <span className={styles.nature} data-tooltip={nature === null ? 'Natureza não capturada' : `Natureza ${nature.name}`}>
                {nature === null ? 'Natureza não capturada' : nature.name}
                {naturePlus !== null && (
                  <em className={styles.natureUp}>
                    {STAT_LABEL[naturePlus]} <CaretUp weight="bold" aria-hidden="true" />
                  </em>
                )}
                {natureMinus !== null && (
                  <em className={styles.natureDown}>
                    {STAT_LABEL[natureMinus]} <CaretDown weight="bold" aria-hidden="true" />
                  </em>
                )}
              </span>
              <span className={styles.item}>
                {heldItem !== null ? (
                  <>
                    <ItemIcon itemDexId={dexId(heldItem)} />
                    {itemLabel(heldItem)}
                  </>
                ) : (
                  'Sem item'
                )}
              </span>
            </div>
            <div className={styles.ability}>
              <b>{ability === null ? 'Habilidade não capturada' : abilityName(ability)}</b>
              {abilityText !== null && (
                <p>
                  <KeywordText text={abilityText} />
                </p>
              )}
            </div>
          </div>
          {evolutionBranches.length > 0 ? (
            <section className={styles.evolutionBranches} aria-label="Evoluções possíveis">
              {evolutionBranches.map((branch) => (
                <div key={branch.speciesId} className={styles.evoBranch}>
                  <span className={styles.evoLink}>
                    {branch.itemId !== null ? (
                      <ItemIcon itemDexId={dexId(branch.itemId)} />
                    ) : branch.level !== null ? (
                      <b>{branch.level}</b>
                    ) : branch.condition ? (
                      <EvolutionCondition condition={branch.condition} />
                    ) : null}
                  </span>
                  <span className={styles.evoArt}>
                    <PokemonArtwork speciesId={branch.speciesId} formId="normal" variant="fill" />
                  </span>
                  <span className={styles.evoName}>{speciesDisplay(branch.speciesId, 'normal').name}</span>
                </div>
              ))}
            </section>
          ) : evolutionLine.length > 1 ? (
            <section className={styles.evolutionLine} aria-label="Linha evolutiva">
              {evolutionLine.map((stage, index) => {
                const stageSpecies = speciesDisplay(stage.speciesId, 'normal');
                const current = stage.speciesId === individual.speciesId;
                return (
                  <div
                    key={`${stage.speciesId}-${stage.level ?? stage.itemId ?? stage.condition ?? 'x'}`}
                    className={styles.evoStage}
                    data-current={current ? 'true' : undefined}
                  >
                    {index > 0 && (
                      <span className={styles.evoLink}>
                        {stage.itemId !== null ? (
                          <ItemIcon itemDexId={dexId(stage.itemId)} />
                        ) : stage.level !== null ? (
                          <b>{stage.level}</b>
                        ) : stage.condition ? (
                          <EvolutionCondition condition={stage.condition} />
                        ) : null}
                      </span>
                    )}
                    <span className={styles.evoArt}>
                      <PokemonArtwork speciesId={stage.speciesId} formId="normal" variant="fill" />
                    </span>
                    <span className={styles.evoName}>{stageSpecies.name}</span>
                  </div>
                );
              })}
            </section>
          ) : null}
        </header>

        <div className={styles.body}>
          <section className={styles.movesPanel} data-column="golpes" aria-label="Golpes">
            <h3 className={styles.panelTitle}>Golpes</h3>
            {!individual.equippedMovesKnown ? (
              <p className={styles.emptyState} role="status">
                Lista de golpes não capturada.
              </p>
            ) : individual.equippedMoves.length === 0 ? (
              <p className={styles.emptyState} role="status">
                Nenhum golpe registrado nesta captura.
              </p>
            ) : (
              <ul className={styles.moveRows}>
                {individual.equippedMoves.slice(0, 4).map((move) => {
                  const display = moveDisplay(move.id);
                  const facts = moveFacts(move.id, packContext.texts);
                  return (
                    <li
                      key={`${move.id}-${move.pp ?? 'x'}-${move.ppUps ?? 'x'}`}
                      data-move-name={display.name}
                      style={{'--move-card-type': typeColorVar(display.type)} as CSSProperties}
                    >
                      <RichTip
                        focusable={false}
                        label={`${display.name}: ficha do golpe`}
                        content={<MoveCardTip moveId={move.id} texts={packContext.texts} />}
                      >
                        <MoveChip
                          name={display.name}
                          type={display.type}
                          category={display.category}
                          power={movePowerLabel(move.id, display.power)}
                          variant="tile"
                        >
                          <MoveMeta pp={move.pp} ppUps={move.ppUps} accuracy={facts?.accuracy ?? null} />
                        </MoveChip>
                      </RichTip>
                      {facts?.description != null && (
                        <p className={styles.moveDescription}>
                          <KeywordText text={facts.description} effects={facts.effects} />
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {individual.learnedMoves.length > 0 && (
              <section className={styles.learned} aria-label="Golpes aprendidos">
                <span className={styles.learnedTitle}>Aprendidos</span>
                <span className={styles.learnedTags}>
                  {individual.learnedMoves.slice(0, 2).map((move) => {
                    const display = moveDisplay(move.id);
                    return (
                      <MoveChip
                        key={move.id}
                        name={display.name}
                        type={display.type}
                        category={display.category}
                        power={movePowerLabel(move.id, display.power)}
                        variant="chip"
                      />
                    );
                  })}
                  {extraLearned.length > 0 && (
                    <span className={styles.extra} data-tooltip={extraNames} data-tooltip-heading="Mais golpes aprendidos">
                      +{extraLearned.length}
                    </span>
                  )}
                </span>
              </section>
            )}
            {equippedPicker !== null && learnedPicker !== null && (
              <Dialog isOpen={swapOpen} onOpenChange={setSwapOpen} title="Trocar golpe">
                <div className={styles.swapBody}>
                  {equippedPicker}
                  {learnedPicker}
                  <MovePreparation individual={individual} plan={moveSwapPlan} onOpenDamage={onOpenDamage} />
                </div>
              </Dialog>
            )}
          </section>

          <section className={styles.statsPanel} data-column="atributos" aria-label="Atributos">
            <h3 className={styles.panelTitle}>
              Atributos <small>{evSummary.text}</small>
            </h3>
            <div className={styles.statList}>
              {STAT_ROWS.map((stat) => {
                const iv = statValue(individual.battleStats.ivs[stat.key]);
                const ev = statValue(individual.battleStats.evs[stat.key]);
                const base = baseStats?.[stat.key] ?? null;
                const natureFactor = stat.key === 'hp' ? 1 : naturePlus === stat.key ? 1.1 : natureMinus === stat.key ? 0.9 : 1;
                const value = computedStat({
                  base,
                  iv,
                  ev,
                  level: individual.level,
                  nature: natureFactor,
                  hp: stat.key === 'hp',
                });
                return (
                  <StatRow
                    key={stat.key}
                    stat={stat}
                    value={value}
                    fill={value === null ? null : Math.min(1, value / statScale)}
                    dots={potentialDots(iv)}
                    potential={iv}
                    ev={ev}
                    nature={naturePlus === stat.key ? 'up' : natureMinus === stat.key ? 'down' : null}
                  />
                );
              })}
            </div>
          </section>

          <section className={styles.typesPanel} data-column="tipos" aria-label="Tipos">
            <TypeGrid kind="defense" factors={defense} />
            <TypeGrid kind="attack" factors={attack} />
          </section>
        </div>
      </section>
    </aside>
  );
}

function MoveCardTip({moveId, texts}: {moveId: string; texts: PackContext['texts']}) {
  const display = moveDisplay(moveId);
  const facts = moveFacts(moveId, texts);
  return (
    <div className={styles.tipCard}>
      <MoveChip
        name={display.name}
        type={display.type}
        category={display.category}
        power={movePowerLabel(moveId, display.power)}
        variant="tile"
      >
        <MoveMeta pp={facts?.pp ?? null} ppUps={null} accuracy={facts?.accuracy ?? null} />
      </MoveChip>
      {facts?.description != null && (
        <p className={styles.tipDescription}>
          <KeywordText text={facts.description} effects={facts.effects} />
        </p>
      )}
    </div>
  );
}
