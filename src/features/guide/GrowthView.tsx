import type {CSSProperties} from 'react';
import {useMemo, useState} from 'react';
import {ArrowRight} from '@phosphor-icons/react';
import {itemLabel} from '../../domain/catalog-labels';
import {dexId, speciesDisplay} from '../../domain/dex';
import type {PlayerIndividual, TrainingStatKey} from '../../platform/api';
import {biomeInfo, Button, ItemIcon, PokemonArtwork, StatusMessage, TypeIcon, typeColorVar, typeInkVar, typeLabel} from '../../ui';
import {EV_SHORTCUTS} from './ev-shortcuts';
import {EventBadge} from './EventBadge';
import {growthMoveChanges, memberPins, placePins, recommendedStats, selectedStat, trailScale} from './growth-model';
import {MovePinIcon} from './MovePinIcon';
import {MoveTag} from './MoveTip';
import {nextBadge} from './outlook-model';
import styles from './GrowthView.module.css';
import type {EvolutionPlanController} from './useEvolutionPlan';
import type {TeamOutlookController} from './useTeamOutlook';
import type {TrainingPlanController} from './useTrainingPlan';

const STAT_ORDER: TrainingStatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const STAT_LABEL: Record<TrainingStatKey, string> = {
  hp: 'HP',
  atk: 'Ataque',
  def: 'Defesa',
  spa: 'At. Esp.',
  spd: 'Df. Esp.',
  spe: 'Velocidade',
};
const STAT_COLOR: Record<TrainingStatKey, string> = {
  hp: '--type-grass',
  atk: '--type-fire',
  def: '--type-electric',
  spa: '--type-water',
  spd: '--type-flying',
  spe: '--type-psychic',
};

export interface GrowthViewProps {
  outlook: TeamOutlookController;
  evolutions: EvolutionPlanController;
  training: TrainingPlanController;
  individuals: ReadonlyMap<string, PlayerIndividual>;
  onRefresh(): void;
  loading: boolean;
}

function speciesOf(individual: PlayerIndividual | undefined, fallbackSpeciesId: string) {
  return speciesDisplay(individual?.speciesId ?? fallbackSpeciesId, individual?.formId ?? 'normal');
}

function Skeleton() {
  return (
    <div className={styles.growth} role="status" aria-busy="true" aria-label="Calculando evoluções e treino">
      <div className={styles.left}>
        {Array.from({length: 6}, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: esqueleto fixo de seis linhas
          <span key={index} className={styles.block} />
        ))}
      </div>
      <div className={styles.right}>
        <span className={styles.block} />
        <span className={styles.block} />
        <span className={styles.block} />
      </div>
    </div>
  );
}

export function GrowthView({outlook, evolutions, training, individuals, onRefresh, loading}: GrowthViewProps) {
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const [chosenStat, setChosenStat] = useState<TrainingStatKey | null>(null);
  const result = outlook.result;
  const members = useMemo(() => result?.members ?? [], [result]);
  const hasParty = [...individuals.values()].some((individual) => individual.location.container === 'party');
  const selected = members.find((member) => member.uuid === selectedUuid) ?? members[0] ?? null;

  if (outlook.phase === 'error') {
    return (
      <div className={styles.state}>
        <StatusMessage tone="error" title="A perspectiva da equipe não foi calculada">
          {outlook.error}
        </StatusMessage>
        <Button variant="secondary" onPress={outlook.request}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (result === null) {
    if (!hasParty && outlook.phase === 'ready') {
      return (
        <div className={styles.state}>
          <p>Sua party está vazia. Atualize do save para ver as evoluções e o treino.</p>
          <Button variant="primary" isDisabled={loading} onPress={onRefresh}>
            {loading ? 'Atualizando…' : 'Atualizar do save'}
          </Button>
        </div>
      );
    }
    return <Skeleton />;
  }
  if (members.length === 0 && !hasParty) {
    return (
      <div className={styles.state}>
        <p>Sua party está vazia. Atualize do save para ver as evoluções e o treino.</p>
        <Button variant="primary" isDisabled={loading} onPress={onRefresh}>
          {loading ? 'Atualizando…' : 'Atualizar do save'}
        </Button>
      </div>
    );
  }

  const scale = trailScale(
    members.map((member) => member.level),
    result.horizonLevel,
  );
  const evolutionMember = evolutions.result?.members.find((member) => member.uuid === selected?.uuid) ?? undefined;
  const moveChanges = selected ? growthMoveChanges(evolutionMember, selected) : [];
  const trainingMember = training.result?.members.find((member) => member.uuid === selected?.uuid) ?? undefined;
  const evs = trainingMember?.evs ?? null;
  const recommended = recommendedStats(evs);
  const stat = selectedStat(evs, chosenStat);
  const stats = evs?.stats ?? null;
  const scaleMax = Math.max(1, ...STAT_ORDER.map((key) => stats?.[key]?.max ?? 0));
  const sources = (evs?.sources ?? []).filter((source) => source.stat === stat).slice(0, 3);
  const currentEv = stat === null ? null : (evs?.currentEvs[stat] ?? null);
  const trainingDone = currentEv === 252;
  const selectedSpecies = selected ? speciesOf(individuals.get(selected.uuid), selected.speciesId) : null;
  const selectedStyle = {
    '--c1': typeColorVar(selectedSpecies?.types[0] ?? null),
    '--c2': typeColorVar(selectedSpecies?.types[1] ?? selectedSpecies?.types[0] ?? null),
  } as CSSProperties;

  return (
    <div className={styles.growth} data-screen="growth">
      {/* biome-ignore lint/a11y/useSemanticElements: a trilha é uma região de conteúdo, não um formulário */}
      <div className={styles.left} data-column="trilha" role="group" aria-label="Trilha de evolução e treino">
        <div className={styles.axis} aria-hidden="true">
          <span />
          <div>
            {scale.ticks.map((tick) => (
              <i key={tick} style={{left: `${scale.x(tick)}%`}}>
                {tick}
              </i>
            ))}
          </div>
        </div>
        <ol className={styles.trail} aria-label="Membros da party">
          {members.map((member) => {
            const individual = individuals.get(member.uuid);
            const species = speciesOf(individual, member.speciesId);
            const currentX = scale.x(member.level);
            const hasNext = member.next.kind !== 'mantém';
            const evolvedNow = member.next.level <= member.level;
            const nextX = hasNext ? (evolvedNow ? Math.min(97, currentX + 9) : scale.x(member.next.level)) : currentX;
            const pins = placePins(
              memberPins(member, scale),
              hasNext
                ? [
                    {x: currentX, halfWidth: 5},
                    {x: nextX, halfWidth: 6},
                  ]
                : [{x: currentX, halfWidth: 5}],
            );
            const rowTint = {
              '--c1': typeColorVar(species.types[0] ?? null),
              '--c2': typeColorVar(species.types[1] ?? species.types[0] ?? null),
            } as CSSProperties;
            return (
              <li key={member.uuid}>
                <button
                  type="button"
                  className={styles.trailRow}
                  aria-pressed={member.uuid === selected?.uuid}
                  onClick={() => setSelectedUuid(member.uuid)}
                  style={rowTint}
                >
                  <span className={styles.who}>
                    <strong data-pokemon-name>{species.name}</strong>
                    <span>
                      {species.types.map((type) => (
                        <span key={type} className={styles.typeDot} style={{background: typeColorVar(type), color: typeInkVar(type)}}>
                          <TypeIcon type={type} label={typeLabel(type)} className={styles.typeIcon} />
                        </span>
                      ))}
                      {member.fromPc && <small>do PC</small>}
                    </span>
                  </span>
                  <span className={styles.lane}>
                    <span className={styles.laneBase} />
                    <span className={styles.laneDone} style={{width: `${currentX}%`}} />
                    {hasNext && (
                      <span className={styles.laneNext} style={{left: `${currentX}%`, width: `${Math.max(0, nextX - currentX)}%`}} />
                    )}
                    <span className={styles.current} style={{left: `${currentX}%`}}>
                      <span className={styles.art}>
                        <PokemonArtwork speciesId={member.speciesId} formId={member.formId} shiny={individual?.shiny} variant="fill" />
                      </span>
                      <b data-overlap="ok">{member.level}</b>
                    </span>
                    {hasNext && (
                      <span className={styles.evolved} style={{left: `${nextX}%`}}>
                        <span className={styles.art}>
                          <PokemonArtwork speciesId={member.next.speciesId} formId={member.next.formId} variant="fill" />
                        </span>
                        <b data-overlap="ok">
                          {member.next.kind === 'item' ? (
                            <span data-tooltip={itemLabel(member.next.itemId)}>
                              <ItemIcon itemDexId={dexId(member.next.itemId)} />
                            </span>
                          ) : (
                            member.next.level
                          )}
                        </b>
                      </span>
                    )}
                    {pins.map((pin) => (
                      <span
                        key={pin.id}
                        className={styles.pin}
                        style={{left: `${pin.x}%`, top: '50%'}}
                        data-overlap="ok"
                        data-pin="true"
                        data-compact={pin.compact ? 'true' : undefined}
                      >
                        {pin.compact ? <MovePinIcon moveId={pin.ideal.moveId} /> : <MoveTag moveId={pin.ideal.moveId} />}
                      </span>
                    ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className={styles.right} data-column="detalhe">
        {selected ? (
          <>
            <section className={styles.evolution} aria-label="Evolução" style={selectedStyle}>
              {selected.steps.some((step) => step.kind === 'evolução') ? (
                [selected.steps[0], ...selected.steps.filter((step) => step.kind === 'evolução')].map((step, index) => {
                  const stepSpecies = speciesDisplay(step.speciesId, step.formId);
                  return (
                    <div key={`${step.speciesId}-${step.level}`} className={styles.evoStep}>
                      {index > 0 && (
                        <span className={styles.evoBadge}>
                          <EventBadge
                            event={
                              index === 1
                                ? nextBadge(selected, (speciesId) => speciesDisplay(speciesId, 'normal').name)
                                : {kind: 'level', level: step.level, missing: 0}
                            }
                          />
                        </span>
                      )}
                      <span className={styles.evoArt}>
                        <PokemonArtwork speciesId={step.speciesId} formId={step.formId} variant="fill" />
                      </span>
                      <b>{stepSpecies.name}</b>
                    </div>
                  );
                })
              ) : (
                <div className={styles.evoStep}>
                  <span className={styles.evoArt}>
                    <PokemonArtwork speciesId={selected.speciesId} formId={selected.formId} variant="fill" />
                  </span>
                  <b>{speciesOf(individuals.get(selected.uuid), selected.speciesId).name}</b>
                  <small>Forma final</small>
                </div>
              )}
            </section>

            {moveChanges.length > 0 && (
              <section className={styles.changes} aria-label="Golpes que mudam de nível">
                {moveChanges.map((change) => (
                  <div key={change.moveId} className={styles.change} data-tone={change.tone}>
                    <MoveTag moveId={change.moveId} />
                    <span>
                      {change.from === null || change.to === null ? (
                        <b>{change.from ?? change.to ?? '—'}</b>
                      ) : (
                        <>
                          <s>{change.from}</s>
                          <ArrowRight aria-hidden="true" />
                          <b>{change.to}</b>
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </section>
            )}

            <section className={styles.stats} aria-label="Atributos">
              {STAT_ORDER.map((key) => {
                const value = stats?.[key]?.now ?? null;
                const max = stats?.[key]?.max ?? null;
                const isRecommended = recommended.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    className={styles.stat}
                    aria-pressed={stat === key}
                    disabled={!isRecommended}
                    onClick={() => isRecommended && setChosenStat(key)}
                    style={{'--bar': `var(${STAT_COLOR[key]})`} as CSSProperties}
                  >
                    <span>{STAT_LABEL[key]}</span>
                    <span className={styles.statBar}>
                      {value !== null && <i style={{width: `${Math.min(100, (value / scaleMax) * 100)}%`}} />}
                      {isRecommended && value !== null && max !== null && max > value && (
                        <em
                          style={{
                            left: `${Math.min(100, (value / scaleMax) * 100)}%`,
                            width: `${Math.min(100, ((max - value) / scaleMax) * 100)}%`,
                          }}
                        />
                      )}
                    </span>
                    <b>{value ?? '—'}</b>
                  </button>
                );
              })}
            </section>

            <section className={styles.train} aria-label="Como treinar">
              <header>
                <h4>Como treinar {stat === null ? 'o atributo' : STAT_LABEL[stat]}</h4>
                <span>
                  {stat !== null && stats !== null ? stats[stat].now : '—'}
                  <ArrowRight aria-hidden="true" />
                  <b>{stat !== null && stats !== null ? stats[stat].max : '—'}</b>
                </span>
              </header>
              {trainingMember === undefined || training.phase === 'building' ? (
                <p>Calculando o treino…</p>
              ) : evs === null ? (
                <p>O app não conseguiu ler o treino deste Pokémon.</p>
              ) : trainingDone ? (
                <p>Treino completo.</p>
              ) : sources.length === 0 ? (
                <p>Nenhum Pokémon comum da sua faixa dá este atributo. Use os itens:</p>
              ) : (
                <>
                  <p>Vencer estes Pokémon dá pontos. O limite é 252; hoje tem {currentEv ?? '—'}.</p>
                  <ul className={styles.sources}>
                    {sources.map((source) => {
                      const sourceSpecies = speciesDisplay(source.speciesId, 'normal');
                      const spawn = source.spawns[0];
                      const biome = spawn ? (biomeInfo(spawn.biomeIds[0] ?? '').short ?? spawn.biomes[0]) : null;
                      return (
                        <li
                          key={`${source.speciesId}-${source.stat}`}
                          data-tooltip={spawn ? spawn.biomes.join(', ') : undefined}
                          data-tooltip-heading={sourceSpecies.name}
                        >
                          <span className={styles.sourceArt}>
                            <PokemonArtwork speciesId={source.speciesId} formId="normal" variant="fill" />
                          </span>
                          <span className={styles.sourceName}>
                            <strong>{sourceSpecies.name}</strong>
                            {biome && <small>{biome}</small>}
                          </span>
                          <b>+{source.amount}</b>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              {stat !== null && !trainingDone && (
                <>
                  <p className={styles.shortcutTitle}>Para ir mais rápido:</p>
                  <ul className={styles.shortcuts}>
                    <li>
                      <ItemIcon itemDexId={dexId(EV_SHORTCUTS[stat].heldItemId)} />
                      <span>
                        <strong>{itemLabel(EV_SHORTCUTS[stat].heldItemId)}</strong>
                        <small>por vitória, segurando</small>
                      </span>
                      <b>+8</b>
                    </li>
                    <li>
                      <ItemIcon itemDexId={dexId(EV_SHORTCUTS[stat].vitaminId)} />
                      <span>
                        <strong>{itemLabel(EV_SHORTCUTS[stat].vitaminId)}</strong>
                        <small>a cada uso</small>
                      </span>
                      <b>+10</b>
                    </li>
                  </ul>
                </>
              )}
            </section>
          </>
        ) : (
          <div className={styles.state}>
            <p>Nenhum membro da party entrou no cálculo. Confira os avisos do guia.</p>
          </div>
        )}
      </div>
    </div>
  );
}
