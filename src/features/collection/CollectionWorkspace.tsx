import {type CSSProperties, useEffect, useId, useState} from 'react';
import {CaretLeft, CaretRight} from '@phosphor-icons/react';
import {ListBox, ListBoxItem} from 'react-aria-components';
import {locationLabel} from '../../domain/location-label';
import {formChipLabel, speciesDisplay} from '../../domain/dex';
import type {PlayerIndividual, PlayerSnapshot} from '../../platform/api';
import {Button, PokeBallMark, PokemonArtwork, TypeIcon, typeColorVar, typeInkVar, typeLabel} from '../../ui';
import styles from './CollectionWorkspace.module.css';

export type CollectionView = 'team' | 'pc';

export interface CollectionWorkspaceProps {
  snapshot: PlayerSnapshot | null;
  view: CollectionView;
  selectedUuid: string | null;
  onSelect(uuid: string): void;
}

type PcBox = {box: number; boxName: string | null; individuals: PlayerIndividual[]};

const BOX_COLUMNS = 5;
const BOX_ROWS = 6;
const BOX_CAPACITY = BOX_COLUMNS * BOX_ROWS;

function sortedIndividuals(individuals: readonly PlayerIndividual[], view: CollectionView) {
  return individuals
    .filter((individual) => (view === 'team' ? individual.location.container === 'party' : individual.location.container === 'pc'))
    .sort((first, second) => {
      if (view === 'team') {
        return first.location.container === 'party' && second.location.container === 'party'
          ? first.location.slot - second.location.slot
          : 0;
      }
      if (first.location.container !== 'pc' || second.location.container !== 'pc') return 0;
      return first.location.box - second.location.box || first.location.slot - second.location.slot;
    });
}

function groupByBox(individuals: readonly PlayerIndividual[]): PcBox[] {
  const boxes = new Map<number, PcBox>();
  for (const individual of individuals) {
    if (individual.location.container !== 'pc') continue;
    const existing = boxes.get(individual.location.box);
    if (existing) {
      existing.individuals.push(individual);
      existing.boxName ??= individual.location.boxName;
    } else {
      boxes.set(individual.location.box, {box: individual.location.box, boxName: individual.location.boxName, individuals: [individual]});
    }
  }
  return [...boxes.values()].sort((first, second) => first.box - second.box);
}

function individualTextValue(individual: PlayerIndividual) {
  const level = individual.level === null ? 'nível não capturado' : `nível ${individual.level}`;
  return `${speciesDisplay(individual.speciesId, individual.formId).name} · ${locationLabel(individual.location)} · ${level}`;
}

function TypeDots({types}: {types: readonly string[]}) {
  return (
    <>
      {types.map((type) => (
        <span key={type} className={styles.typeDot} style={{background: typeColorVar(type), color: typeInkVar(type)}}>
          <TypeIcon type={type} label={typeLabel(type)} className={styles.typeIcon} />
        </span>
      ))}
    </>
  );
}

function TeamCard({individual, selected, onSelect}: {individual: PlayerIndividual; selected: boolean; onSelect(uuid: string): void}) {
  const display = speciesDisplay(individual.speciesId, individual.formId);
  const chipText = formChipLabel(individual.speciesId, individual.formId);
  const textValue = individualTextValue(individual);
  return (
    <ListBoxItem
      id={individual.uuid}
      textValue={textValue}
      aria-label={textValue}
      onAction={() => onSelect(individual.uuid)}
      data-individual-id={individual.uuid}
      className={styles.sideCard}
      data-selected={selected ? 'true' : undefined}
      style={{'--c1': typeColorVar(display.types[0] ?? null)} as CSSProperties}
    >
      <span className={styles.sideArt}>
        <PokemonArtwork speciesId={individual.speciesId} formId={individual.formId} shiny={individual.shiny === true} variant="fill" />
      </span>
      <span className={styles.sideText}>
        <strong data-pokemon-name>{display.name}</strong>
        <span>
          <TypeDots types={display.types} />
          <small>Nv. {individual.level ?? '?'}</small>
          {chipText && <small>{chipText}</small>}
        </span>
      </span>
    </ListBoxItem>
  );
}

function EmptySlot({slot}: {slot: number}) {
  return (
    <div className={styles.emptySlot} data-slot={slot}>
      <PokeBallMark className={styles.emptyMark} />
      <span>Livre</span>
    </div>
  );
}

function BoxBoard({box, selectedUuid, onSelect}: {box: PcBox; selectedUuid: string | null; onSelect(uuid: string): void}) {
  const headingId = useId();
  const occupied = new Map(box.individuals.map((individual) => [individual.location.slot, individual]));
  const selectedKeys =
    selectedUuid !== null && box.individuals.some((individual) => individual.uuid === selectedUuid) ? [selectedUuid] : [];
  return (
    <section className={styles.boxBoard} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.visuallyHidden}>
        Caixa {box.box}
      </h3>
      <ListBox
        aria-label={`Caixa ${box.box}`}
        layout="grid"
        className={styles.boxGrid}
        items={box.individuals}
        selectedKeys={selectedKeys}
        selectionMode="single"
        selectionBehavior="replace"
        onSelectionChange={(keys) => {
          if (keys === 'all') return;
          const selection = keys.values().next();
          if (!selection.done) onSelect(String(selection.value));
        }}
      >
        {(individual) => {
          const display = speciesDisplay(individual.speciesId, individual.formId);
          const textValue = individualTextValue(individual);
          const slot = individual.location.slot;
          return (
            <ListBoxItem
              id={individual.uuid}
              textValue={textValue}
              aria-label={textValue}
              onAction={() => onSelect(individual.uuid)}
              data-individual-id={individual.uuid}
              className={styles.boxItem}
              style={
                {
                  '--c1': typeColorVar(display.types[0] ?? null),
                  gridColumn: (slot % BOX_COLUMNS) + 1,
                  gridRow: Math.floor(slot / BOX_COLUMNS) + 1,
                } as CSSProperties
              }
            >
              <PokemonArtwork
                speciesId={individual.speciesId}
                formId={individual.formId}
                shiny={individual.shiny === true}
                variant="fill"
              />
              <span className={styles.levelBadge} data-overlap="ok">
                {individual.level ?? '?'}
              </span>
            </ListBoxItem>
          );
        }}
      </ListBox>
      {Array.from({length: BOX_CAPACITY}, (_, slot) => slot)
        .filter((slot) => !occupied.has(slot))
        .map((slot) => (
          <span
            key={slot}
            className={styles.boxSocket}
            aria-hidden="true"
            style={{gridColumn: (slot % BOX_COLUMNS) + 1, gridRow: Math.floor(slot / BOX_COLUMNS) + 1}}
          />
        ))}
    </section>
  );
}

export function CollectionWorkspace({snapshot, view, selectedUuid, onSelect}: CollectionWorkspaceProps) {
  const headingId = useId();
  const individuals = snapshot?.individuals ?? [];
  const allInView = sortedIndividuals(individuals, view);
  const boxes = view === 'pc' ? groupByBox(allInView) : [];
  const selectedBox = selectedUuid === null ? undefined : individuals.find((individual) => individual.uuid === selectedUuid)?.location;
  const [boxChoice, setBoxChoice] = useState<number | null>(null);
  const activeBox =
    (boxChoice === null ? undefined : boxes.find((box) => box.box === boxChoice)) ??
    (selectedBox?.container === 'pc' ? boxes.find((box) => box.box === selectedBox.box) : undefined) ??
    boxes[0];
  const boxIndex = activeBox === undefined ? -1 : boxes.findIndex((box) => box.box === activeBox.box);
  const selectedPcBox = selectedBox?.container === 'pc' ? selectedBox.box : null;
  const heading = view === 'team' ? 'Equipe' : 'PC';

  useEffect(() => {
    if (selectedPcBox !== null) setBoxChoice(selectedPcBox);
  }, [selectedPcBox]);

  if (view === 'team') {
    const party = allInView.slice(0, 6);
    const emptySlots = Array.from({length: Math.max(0, 6 - party.length)}, (_, index) => party.length + index);
    return (
      <section className={styles.root} data-testid="collection" data-screen="colecao" aria-labelledby={headingId}>
        <h2 id={headingId} className={styles.visuallyHidden}>
          {heading}
        </h2>
        {snapshot === null ? (
          <p className={styles.emptyState} role="status">
            Nenhuma captura disponível.
          </p>
        ) : (
          <ListBox
            aria-label="Pokémon da equipe"
            className={styles.sideList}
            style={{flexGrow: party.length}}
            items={party}
            selectedKeys={selectedUuid !== null && party.some((individual) => individual.uuid === selectedUuid) ? [selectedUuid] : []}
            selectionMode="single"
            selectionBehavior="replace"
            onSelectionChange={(keys) => {
              if (keys === 'all') return;
              const selection = keys.values().next();
              if (!selection.done) onSelect(String(selection.value));
            }}
          >
            {(individual) => (
              <TeamCard key={individual.uuid} individual={individual} selected={individual.uuid === selectedUuid} onSelect={onSelect} />
            )}
          </ListBox>
        )}
        {snapshot !== null && (
          <div className={styles.emptyTeam} style={{flexGrow: emptySlots.length}} hidden={emptySlots.length === 0}>
            {emptySlots.map((slot) => (
              <EmptySlot key={slot} slot={slot} />
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className={styles.root} data-testid="collection" data-screen="pc" aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.visuallyHidden}>
        PC
      </h2>
      {snapshot === null ? (
        <p className={styles.emptyState} role="status">
          Nenhuma captura disponível.
        </p>
      ) : activeBox === undefined ? (
        <p className={styles.emptyState} role="status">
          PC vazio nesta captura.
        </p>
      ) : (
        <div className={styles.box}>
          <header className={styles.boxHead}>
            <Button
              variant="quiet"
              className={styles.boxArrow}
              aria-label="Caixa anterior"
              isDisabled={boxIndex <= 0}
              onPress={() => setBoxChoice(boxes[Math.max(0, boxIndex - 1)]?.box ?? activeBox.box)}
            >
              <CaretLeft aria-hidden="true" weight="bold" />
            </Button>
            <strong>{activeBox.boxName ?? `Caixa ${activeBox.box + 1}`}</strong>
            <Button
              variant="quiet"
              className={styles.boxArrow}
              aria-label="Caixa seguinte"
              isDisabled={boxIndex >= boxes.length - 1}
              onPress={() => setBoxChoice(boxes[Math.min(boxes.length - 1, boxIndex + 1)]?.box ?? activeBox.box)}
            >
              <CaretRight aria-hidden="true" weight="bold" />
            </Button>
          </header>
          <BoxBoard key={activeBox.box} box={activeBox} selectedUuid={selectedUuid} onSelect={onSelect} />
          <span className={styles.boxCount}>
            {activeBox.individuals.length}/{BOX_CAPACITY}
          </span>
        </div>
      )}
    </section>
  );
}
