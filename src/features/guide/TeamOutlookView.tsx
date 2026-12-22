import type {CSSProperties} from 'react';
import {useMemo, useRef, useState} from 'react';
import {Check, X} from '@phosphor-icons/react';
import {abilityName, moveDisplay, speciesBaseStats, speciesDisplay} from '../../domain/dex';
import {movePowerLabel} from '../../domain/move-power';
import type {CapturePlanResult, PlayerIndividual, PlayerStat} from '../../platform/api';
import {
  Button,
  KeywordText,
  MoveChip,
  MoveMeta,
  PokemonArtwork,
  RichTip,
  StatusMessage,
  StrengthRing,
  TypeBadge,
  TypeIcon,
  typeColorVar,
  typeInkVar,
  typeLabel,
} from '../../ui';
import {EventBadge} from './EventBadge';
import {MoveCardTip} from './MoveTip';
import {boardCells, boardRows, captureSuggestionFor, idealLabel, nextBadge, selectedMember} from './outlook-model';
import styles from './TeamOutlookView.module.css';
import {abilityDescription, moveText} from './texts';
import type {TeamOutlookController} from './useTeamOutlook';

const STAT_ROWS: Array<{stat: PlayerStat; label: string; color: string}> = [
  {stat: 'hp', label: 'HP', color: '--type-grass'},
  {stat: 'atk', label: 'Ataque', color: '--type-fire'},
  {stat: 'def', label: 'Defesa', color: '--type-electric'},
  {stat: 'spa', label: 'At. Esp.', color: '--type-water'},
  {stat: 'spd', label: 'Df. Esp.', color: '--type-flying'},
  {stat: 'spe', label: 'Veloc.', color: '--type-psychic'},
];

export interface TeamOutlookViewProps {
  outlook: TeamOutlookController;
  captures: CapturePlanResult | null;
  individuals: ReadonlyMap<string, PlayerIndividual>;
  onOpenCaptures(opponentId: string | null): void;
  onRefresh(): void;
  loading: boolean;
}

type RowItem =
  | {kind: 'member'; uuid: string; member: NonNullable<ReturnType<typeof selectedMember>>}
  | {kind: 'excluded'; uuid: string; reason: string}
  | {kind: 'empty'; uuid: string};

function speciesOf(individual: PlayerIndividual | undefined, fallbackSpeciesId: string) {
  return speciesDisplay(individual?.speciesId ?? fallbackSpeciesId, individual?.formId ?? 'normal');
}

function BoardTip({
  name,
  level,
  winners,
}: {
  name: string;
  level: number;
  winners: Array<{uuid: string; speciesId: string; formId: string; name: string}>;
}) {
  return (
    <div className={styles.boardTip}>
      <strong>
        {name} · Nv. {level}
      </strong>
      {winners.length === 0 ? (
        <p>Ninguém da equipe vence. Clique para ver capturas.</p>
      ) : (
        <ul>
          {winners.map((winner) => (
            <li key={winner.uuid}>
              <span className={styles.boardTipArt}>
                <PokemonArtwork speciesId={winner.speciesId} formId={winner.formId} variant="fill" />
              </span>
              {winner.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div className={styles.outlook} role="status" aria-busy="true" aria-label="Calculando a perspectiva da equipe">
      <div className={styles.column}>
        <span className={`${styles.block} ${styles.coverSkeleton}`} />
        <span className={`${styles.block} ${styles.boardSkeleton}`} />
      </div>
      <div className={styles.column}>
        {Array.from({length: 6}, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: esqueleto fixo de seis linhas, sem identidade própria
          <span key={index} className={`${styles.block} ${styles.rowSkeleton}`} />
        ))}
      </div>
      <div className={styles.column}>
        <span className={`${styles.block} ${styles.bannerSkeleton}`} />
        <span className={`${styles.block} ${styles.journeySkeleton}`} />
        <span className={`${styles.block} ${styles.movesSkeleton}`} />
      </div>
    </div>
  );
}

export function TeamOutlookView({outlook, captures, individuals, onOpenCaptures, onRefresh, loading}: TeamOutlookViewProps) {
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const rowRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const result = outlook.result;
  const party = useMemo(
    () =>
      [...individuals.values()]
        .filter((individual) => individual.location.container === 'party')
        .sort((left, right) =>
          left.location.container === 'party' && right.location.container === 'party' ? left.location.slot - right.location.slot : 0,
        )
        .slice(0, 6),
    [individuals],
  );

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
    if (outlook.phase === 'ready') return <Skeleton />;
    if (party.length === 0) {
      return (
        <div className={styles.state}>
          <p>Sua party está vazia. Atualize do save para ver a perspectiva da equipe.</p>
          <Button variant="primary" isDisabled={loading} onPress={onRefresh}>
            {loading ? 'Atualizando…' : 'Atualizar do save'}
          </Button>
        </div>
      );
    }
    return <Skeleton />;
  }

  const selected = selectedMember(result, selectedUuid);
  const memberById = new Map(result.members.map((member) => [member.uuid, member]));
  const excludedById = new Map(result.excluded.map((entry) => [entry.uuid, entry]));
  const rowUuids: string[] = party.map((individual) => individual.uuid);
  for (const member of result.members) if (!rowUuids.includes(member.uuid)) rowUuids.push(member.uuid);
  const rows: RowItem[] = rowUuids.map((uuid) => {
    const member = memberById.get(uuid);
    if (member) return {kind: 'member', uuid, member};
    const excluded = excludedById.get(uuid);
    if (excluded) return {kind: 'excluded', uuid, reason: excluded.reason};
    return {kind: 'empty', uuid};
  });
  while (rows.length < 6) rows.push({kind: 'empty', uuid: `empty-${rows.length}`});

  const cells = boardCells(result, selected?.uuid ?? null);
  const covered = result.covered;
  const nameOf = (speciesId: string) => speciesDisplay(speciesId, 'normal').name;
  const focusRow = (index: number, delta: number) => {
    const next = rowRefs.current[index + delta];
    next?.focus();
  };

  const selectedSpecies = selected ? speciesOf(individuals.get(selected.uuid), selected.speciesId) : null;
  const selectedIndividual = selected ? individuals.get(selected.uuid) : undefined;
  const abilityId = selectedIndividual?.observed.ability ?? null;
  const abilityText = abilityId === null ? null : abilityDescription(abilityId);
  const baseStats = selected ? speciesBaseStats(selected.speciesId, selectedIndividual?.formId ?? 'normal') : null;
  const selectedStyle = {
    '--c1': typeColorVar(selectedSpecies?.types[0] ?? null),
    '--c2': typeColorVar(selectedSpecies?.types[1] ?? selectedSpecies?.types[0] ?? null),
  } as CSSProperties;

  const stepsForJourney = selected
    ? selected.stay
      ? [
          ...selected.steps.slice(0, -1),
          {
            kind: 'horizonte' as const,
            speciesId: selected.next.speciesId,
            formId: selected.next.formId,
            level: result.horizonLevel,
            wins: selected.next.wins,
            total: selected.next.total,
          },
          {
            kind: 'horizonte' as const,
            speciesId: selected.stay.speciesId,
            formId: selected.stay.formId,
            level: selected.stay.level,
            wins: selected.stay.wins,
            total: selected.stay.total,
          },
        ]
      : selected.steps
    : [];

  return (
    <div className={styles.outlook} data-screen="equipe">
      {/* biome-ignore lint/a11y/useSemanticElements: a coluna é uma região de conteúdo, não um formulário */}
      <div className={`${styles.column} ${styles.left}`} data-column="adversarios" role="group" aria-label="Adversários da faixa">
        <div className={styles.cover}>
          <b>{covered}</b>
          <p>dos {result.opponents.length} adversários da sua faixa a equipe vence</p>
        </div>
        <div className={styles.board} style={{'--rows': boardRows(cells.length)} as CSSProperties}>
          {cells.map((cell) => {
            const display = speciesDisplay(cell.opponent.speciesId, 'normal');
            const winners = cell.winners.map((uuid) => {
              const individual = individuals.get(uuid);
              const member = memberById.get(uuid);
              return {
                uuid,
                speciesId: individual?.speciesId ?? member?.speciesId ?? '',
                formId: individual?.formId ?? member?.formId ?? 'normal',
                name: speciesOf(individual, member?.speciesId ?? '').name,
              };
            });
            const label =
              winners.length === 0
                ? `${display.name}, nível ${cell.opponent.level}: ninguém da equipe vence. Abre capturas.`
                : `${display.name}, nível ${cell.opponent.level}. Vencem: ${winners.map((winner) => winner.name).join(', ')}.`;
            return (
              <RichTip
                key={cell.opponent.id}
                className={styles.cellWrap}
                focusable={false}
                label={label}
                content={<BoardTip name={display.name} level={cell.opponent.level} winners={winners} />}
              >
                <button
                  type="button"
                  className={styles.cell}
                  data-state={cell.state}
                  aria-label={label}
                  onClick={cell.state === 'gap' ? () => onOpenCaptures(cell.opponent.id) : undefined}
                >
                  <PokemonArtwork speciesId={cell.opponent.speciesId} formId="normal" variant="fill" />
                  {cell.state === 'selected' && <Check className={styles.cellMark} weight="bold" aria-hidden="true" data-overlap="ok" />}
                  {cell.state === 'gap' && <X className={styles.cellMark} weight="bold" aria-hidden="true" data-overlap="ok" />}
                </button>
              </RichTip>
            );
          })}
        </div>
      </div>

      <div className={`${styles.column} ${styles.middle}`} data-column="linhas">
        <div className={styles.rowsHead}>
          <span>Hoje</span>
          <span>Próximo passo</span>
        </div>
        <ol className={styles.rows} aria-label="Sua equipe">
          {rows.map((row, index) => {
            if (row.kind === 'empty') {
              return (
                <li key={row.uuid} className={styles.row}>
                  <span className={styles.emptyRow}>Vaga livre</span>
                </li>
              );
            }
            if (row.kind === 'excluded') {
              const individual = individuals.get(row.uuid);
              const species = speciesOf(individual, '');
              return (
                <li key={row.uuid} className={styles.row}>
                  <span className={styles.excludedRow} data-tooltip={row.reason}>
                    <span className={styles.rowArt}>
                      <PokemonArtwork speciesId={individual?.speciesId ?? ''} formId={individual?.formId ?? 'normal'} variant="fill" />
                    </span>
                    <span className={styles.rowName}>
                      <strong data-pokemon-name>{species.name}</strong>
                      <small>Sem cálculo</small>
                    </span>
                  </span>
                </li>
              );
            }
            const {member} = row;
            const individual = individuals.get(row.uuid);
            const species = speciesOf(individual, member.speciesId);
            const todayWins = member.wins.filter(Boolean).length;
            const capture = captureSuggestionFor(member, captures);
            const captureFinal = capture === null ? null : (capture.stages.at(-1)?.speciesId ?? capture.speciesId);
            const nextSpeciesId = captureFinal ?? member.next.speciesId;
            const nextWins = capture?.winsHorizon ?? member.next.wins;
            const nextTotal = capture?.total ?? member.next.total;
            const badge = capture
              ? ({kind: 'capture', name: speciesDisplay(capture.speciesId, 'normal').name} as const)
              : nextBadge(member, nameOf);
            const rowTint = {
              '--c1': typeColorVar(species.types[0] ?? null),
              '--c2': typeColorVar(species.types[1] ?? species.types[0] ?? null),
            } as CSSProperties;
            return (
              <li key={row.uuid} className={styles.row} style={rowTint} data-from-pc={member.fromPc ? 'true' : undefined}>
                <button
                  type="button"
                  ref={(node) => {
                    rowRefs.current[index] = node;
                  }}
                  className={styles.rowButton}
                  aria-pressed={member.uuid === selected?.uuid}
                  onClick={() => setSelectedUuid(member.uuid)}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      focusRow(index, 1);
                    } else if (event.key === 'ArrowUp') {
                      event.preventDefault();
                      focusRow(index, -1);
                    }
                  }}
                >
                  <StrengthRing
                    speciesId={member.speciesId}
                    formId={member.formId}
                    shiny={individual?.shiny}
                    wins={todayWins}
                    total={result.opponents.length}
                    name={species.name}
                    when="hoje"
                  />
                  <span className={styles.rowName}>
                    <strong data-pokemon-name>{species.name}</strong>
                    <span className={styles.rowTypes}>
                      {species.types.map((type) => (
                        <span key={type} className={styles.rowType} style={{background: typeColorVar(type), color: typeInkVar(type)}}>
                          <TypeIcon type={type} label={typeLabel(type)} className={styles.rowTypeIcon} />
                        </span>
                      ))}
                      <small>
                        Nv. {member.level}
                        {member.fromPc && <em data-tooltip="Sugestão para a vaga livre da party">do PC</em>}
                      </small>
                    </span>
                  </span>
                  <EventBadge event={badge} />
                  <StrengthRing
                    speciesId={nextSpeciesId}
                    formId={member.next.formId}
                    wins={nextWins}
                    total={nextTotal}
                    name={nameOf(nextSpeciesId)}
                    when={`no Nv. ${member.next.level}`}
                  />
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className={`${styles.column} ${styles.right}`} data-column="detalhe">
        {selected && selectedSpecies ? (
          <>
            <div className={styles.banner} style={selectedStyle}>
              <span className={styles.bannerArt}>
                <PokemonArtwork
                  speciesId={selected.speciesId}
                  formId={selectedIndividual?.formId ?? selected.formId}
                  shiny={selectedIndividual?.shiny}
                  variant="fill"
                />
              </span>
              <div className={styles.bannerInfo}>
                <h3>{selectedSpecies.name}</h3>
                <div className={styles.types}>
                  {selectedSpecies.types.map((type) => (
                    <TypeBadge key={type} type={type} size="md" />
                  ))}
                </div>
                <div className={styles.ability}>
                  <b>{abilityId === null ? 'Habilidade não capturada' : abilityName(abilityId)}</b>
                  {abilityText !== null && <p>{abilityText}</p>}
                </div>
              </div>
              {baseStats && (
                <div className={styles.stats}>
                  {STAT_ROWS.map((row) => (
                    <div key={row.stat} className={styles.stat} style={{'--bar': `var(${row.color})`} as CSSProperties}>
                      <span>{row.label}</span>
                      <span className={styles.statBar}>
                        <i style={{width: `${Math.min(100, baseStats[row.stat] / 1.8)}%`}} />
                      </span>
                      <b>{baseStats[row.stat]}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* biome-ignore lint/a11y/useSemanticElements: a jornada é um gráfico de passos, não um formulário */}
            <div className={styles.journey} role="group" aria-label="Jornada do membro">
              {stepsForJourney.flatMap((step, index) => {
                const stepSpecies = speciesOf(individuals.get(selected.uuid), step.speciesId);
                const nodes = [];
                if (index > 0) {
                  nodes.push(
                    // biome-ignore lint/suspicious/noArrayIndexKey: a jornada é posicional; etapa repetida tem o mesmo nível
                    <span key={`link-${step.speciesId}-${step.level}-${index}`} className={styles.journeyLink}>
                      <EventBadge
                        event={
                          index === 1
                            ? nextBadge(selected, nameOf)
                            : {
                                kind: 'level',
                                level: step.level,
                                missing: Math.max(0, step.level - (stepsForJourney[index - 1]?.level ?? step.level)),
                              }
                        }
                      />
                    </span>,
                  );
                }
                nodes.push(
                  // biome-ignore lint/suspicious/noArrayIndexKey: a jornada é posicional; etapa repetida tem o mesmo nível
                  <div key={`${step.speciesId}-${step.level}-${index}`} className={styles.journeyStep}>
                    <StrengthRing
                      speciesId={step.speciesId}
                      formId={step.formId}
                      wins={step.wins}
                      total={step.total}
                      name={stepSpecies.name}
                      when={step.kind === 'hoje' ? 'hoje' : `no Nv. ${step.level}`}
                    />
                    <small>{step.kind === 'hoje' ? 'hoje' : `Nv. ${step.level}`}</small>
                    {selected.stay && index === stepsForJourney.length - 1 && <em>se ficar</em>}
                  </div>,
                );
                return nodes;
              })}
            </div>

            <ul className={styles.moves} aria-label="Golpes do membro">
              {selected.moves.map((slot, index) => {
                const currentDisplay = slot.moveId === null ? null : moveDisplay(slot.moveId);
                const currentText = slot.moveId === null ? null : moveText(slot.moveId);
                const idealDisplay = slot.ideal === null ? null : moveDisplay(slot.ideal.moveId);
                const idealText = slot.ideal === null ? null : moveText(slot.ideal.moveId);
                if (slot.moveId === null && !slot.ideal) {
                  return (
                    // biome-ignore lint/suspicious/noArrayIndexKey: o espaço do golpe é posicional (1 a 4)
                    <li key={`free-${index}`} className={`${styles.moveCard} ${styles.freeSlot}`}>
                      <span>Espaço livre</span>
                    </li>
                  );
                }
                if (!slot.ideal) {
                  const slotKey = `slot-${index}-${slot.moveId ?? 'livre'}`;
                  return (
                    <li
                      key={slotKey}
                      className={styles.moveCard}
                      style={{'--move-card-type': typeColorVar(currentDisplay?.type ?? null)} as CSSProperties}
                    >
                      <RichTip
                        focusable={false}
                        label={`${currentDisplay?.name ?? ''}: ficha do golpe`}
                        content={<MoveCardTip moveId={slot.moveId ?? ''} />}
                      >
                        <MoveChip
                          name={currentDisplay?.name ?? ''}
                          type={currentDisplay?.type ?? null}
                          category={currentDisplay?.category ?? null}
                          power={movePowerLabel(slot.moveId, currentDisplay?.power)}
                          variant="tile"
                        >
                          <MoveMeta pp={currentText?.pp ?? null} ppUps={null} accuracy={currentText?.accuracy ?? null} />
                        </MoveChip>
                      </RichTip>
                      {currentText?.description != null && (
                        <p className={styles.moveDescription}>
                          <KeywordText text={currentText.description} effects={currentText.effects} />
                        </p>
                      )}
                    </li>
                  );
                }
                const label = idealLabel(slot, nameOf(selected.next.speciesId));
                const idealKey = `slot-${index}-${slot.moveId ?? 'livre'}-${slot.ideal.moveId}`;
                return (
                  <li
                    key={idealKey}
                    className={`${styles.moveCard} ${styles.moveDuo}`}
                    style={{'--move-card-type': typeColorVar(idealDisplay?.type ?? currentDisplay?.type ?? null)} as CSSProperties}
                  >
                    <div className={styles.duoHalf}>
                      <RichTip
                        focusable={false}
                        label={`${currentDisplay?.name ?? 'Espaço livre'}: ficha do golpe`}
                        content={slot.moveId === null ? <span>Espaço livre</span> : <MoveCardTip moveId={slot.moveId} />}
                      >
                        {currentDisplay ? (
                          <MoveChip
                            name={currentDisplay.name}
                            type={currentDisplay.type}
                            category={currentDisplay.category}
                            power={movePowerLabel(slot.moveId, currentDisplay.power)}
                            variant="tile"
                          >
                            <MoveMeta pp={currentText?.pp ?? null} ppUps={null} accuracy={currentText?.accuracy ?? null} />
                          </MoveChip>
                        ) : (
                          <span className={styles.freeHalf}>Espaço livre</span>
                        )}
                      </RichTip>
                    </div>
                    <span className={styles.duoSeal} data-overlap="ok" data-tooltip={label}>
                      ↓ {label}
                    </span>
                    <div className={`${styles.duoHalf} ${styles.duoIdeal}`}>
                      <RichTip
                        focusable={false}
                        label={`${idealDisplay?.name ?? ''}: ficha do golpe`}
                        content={<MoveCardTip moveId={slot.ideal.moveId} />}
                      >
                        <MoveChip
                          name={idealDisplay?.name ?? ''}
                          type={idealDisplay?.type ?? null}
                          category={idealDisplay?.category ?? null}
                          power={movePowerLabel(slot.ideal.moveId, idealDisplay?.power)}
                          variant="tile"
                          aside={
                            slot.ideal.gainPercent !== null && slot.ideal.gainPercent > 0 ? (
                              <b className={styles.gain} data-tooltip="Dano médio contra os adversários da sua faixa">
                                +{slot.ideal.gainPercent}% de dano
                              </b>
                            ) : undefined
                          }
                        >
                          <MoveMeta pp={idealText?.pp ?? null} ppUps={null} accuracy={idealText?.accuracy ?? null} />
                        </MoveChip>
                      </RichTip>
                    </div>
                  </li>
                );
              })}
            </ul>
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

/** Selo da troca no rodapé do modo PvE: quem entra no lugar de quem. */
export function outlookSwapChip(
  member: NonNullable<ReturnType<typeof selectedMember>>,
  individuals: ReadonlyMap<string, PlayerIndividual>,
): {replacedName: string; incomingName: string; incomingItem: string | null} | null {
  if (member.next.kind !== 'troca') return null;
  const incoming = individuals.get(member.next.uuid);
  return {
    replacedName: speciesOf(individuals.get(member.uuid), member.speciesId).name,
    incomingName: speciesOf(incoming, member.next.speciesId).name,
    incomingItem: incoming?.observed.heldItem ?? null,
  };
}
