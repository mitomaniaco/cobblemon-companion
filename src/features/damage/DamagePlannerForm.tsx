import {useEffect, useId, useRef, useState, type CSSProperties, type FormEvent} from 'react';
import {Check} from '@phosphor-icons/react';
import {itemLabel} from '../../domain/catalog-labels';
import {dexId, moveDisplay, speciesDisplay} from '../../domain/dex';
import {movePowerLabel} from '../../domain/move-power';
import {getActivePackTexts} from '../../platform/pack-store';
import type {PlayerIndividual, PlayerSnapshot} from '../../platform/api';
import {
  Button,
  Checkbox,
  ComboBox,
  Disclosure,
  HpBar,
  ItemIcon,
  KeywordText,
  MoveChip,
  MoveMeta,
  MovePicker,
  PokeBallMark,
  PokemonArtwork,
  RichTip,
  SegmentedControl,
  Select,
  StatusMessage,
  TypeBadge,
  TypeMultiplier,
  type ComboBoxOption,
  type SelectOption,
} from '../../ui';
import type {DamagePlannerController} from './controller';
import {
  DAMAGE_CONFIRMATION_KEYS,
  damageConfirmationCopy,
  damageEfficacy,
  damageMoveAccuracy,
  damageNatureOptions,
  damagePercentRange,
  damageSpeciesOptions,
  DAMAGE_STATS,
  DAMAGE_STAT_LABELS,
  DAMAGE_TRAINING_OPTIONS,
  damageMoveSupported,
  getDamagePlannerView,
  parseDamageInteger,
} from './model';
import styles from './DamagePlannerForm.module.css';

const SLOT_LABEL = '1. Golpe equipado';

export interface DamagePlannerFormProps {
  individual: PlayerIndividual;
  snapshot: PlayerSnapshot;
  controller: DamagePlannerController;
  onSelectIndividual(uuid: string): void;
}

function signed(value: number) {
  return value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0';
}

/** Card completo do golpe na dica; fica local para o Dano não importar o interior do Guia. */
function MoveCardTip({moveId}: {moveId: string}) {
  const display = moveDisplay(moveId);
  const text = getActivePackTexts().moves[moveId];
  return (
    <div className={styles.tipCard}>
      <MoveChip
        name={display.name}
        type={display.type}
        category={display.category}
        power={movePowerLabel(moveId, display.power)}
        variant="tile"
      >
        <MoveMeta pp={text?.pp ?? null} ppUps={null} accuracy={text?.accuracy ?? null} />
      </MoveChip>
      {text?.description != null && (
        <p className={styles.tipDescription}>
          <KeywordText text={text.description} effects={text.effects} />
        </p>
      )}
    </div>
  );
}

function partyOf(snapshot: PlayerSnapshot): Array<{member: PlayerIndividual; slot: number}> {
  return snapshot.individuals
    .flatMap((member) => (member.location.container === 'party' ? [{member, slot: member.location.slot}] : []))
    .sort((left, right) => left.slot - right.slot)
    .slice(0, 6);
}

export function DamagePlannerForm({individual, snapshot, controller, onSelectIndividual}: DamagePlannerFormProps) {
  const {state} = controller;
  const view = getDamagePlannerView(individual, state);
  const ids = useId();
  const levelId = `${ids}-level`;
  const resultRef = useRef<HTMLDivElement>(null);
  const [speciesQuery, setSpeciesQuery] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const calculating = state.phase === 'calculating';
  const confirmedCount = DAMAGE_CONFIRMATION_KEYS.filter((key) => state.confirmations[key]).length;
  const catalogSpecies = damageSpeciesOptions();
  const catalogNatures = damageNatureOptions();
  const speciesOptions: ComboBoxOption[] = catalogSpecies.map((species) => ({key: species.id, label: species.name}));
  const natureOptions: SelectOption[] = catalogNatures.map((nature) => ({key: nature.id, label: nature.name}));
  const abilityOptions: SelectOption[] = view.abilities.map((ability) => ({key: ability.id, label: ability.name}));
  const selectedSpeciesAvailable = catalogSpecies.some((species) => species.id === state.target.speciesId);
  const actor = speciesDisplay(individual.speciesId, individual.formId);
  const targetSpeciesId = selectedSpeciesAvailable ? `cobblemon:${state.target.speciesId.replace(/^[^:]+:/, '')}` : null;
  const target = targetSpeciesId ? speciesDisplay(targetSpeciesId, 'normal') : null;
  const targetLevel = parseDamageInteger(state.target.level, 1, 100);
  const result = state.result;
  const evTotal = DAMAGE_STATS.reduce((sum, stat) => sum + (parseDamageInteger(state.target.evs[stat], 0, 252) ?? 0), 0);
  const party = partyOf(snapshot);

  useEffect(() => {
    setSpeciesQuery(catalogSpecies.find((species) => species.id === state.target.speciesId)?.name ?? '');
  }, [catalogSpecies, state.target.speciesId]);

  const firstCandidateId = view.candidateMoves[0]?.id;
  const candidateUnset = state.candidateMoveId === '';
  const {selectCandidate} = controller;
  useEffect(() => {
    if (candidateUnset && firstCandidateId !== undefined) selectCandidate(firstCandidateId);
  }, [candidateUnset, firstCandidateId, selectCandidate]);

  useEffect(() => {
    if (state.result !== null) resultRef.current?.scrollIntoView({block: 'nearest'});
  }, [state.result]);

  const candidateMove = individual.learnedMoves.find((move) => move.id === state.candidateMoveId);
  const candidateSupported = state.candidateMoveId !== '' && view.candidateMoves.some((move) => move.id === state.candidateMoveId);
  const slotItems = individual.equippedMoves.map((move, index) => {
    const display = moveDisplay(move.id);
    return {
      key: String(index),
      textValue: `Golpe ${index + 1} · ${display.name}`,
      name: display.name,
      type: display.type,
      category: display.category,
      power: display.power,
      isDisabled: !damageMoveSupported(move.id),
      note: 'Fora do cálculo',
      meta: <MoveMeta pp={move.pp} ppUps={move.ppUps} accuracy={damageMoveAccuracy(move.id)} />,
    };
  });
  const candidateOptions: SelectOption[] = view.candidateMoves.map((move) => ({
    key: move.id,
    label: moveDisplay(move.id).name,
  }));
  if (state.candidateMoveId && !candidateSupported) {
    candidateOptions.unshift({key: state.candidateMoveId, label: `${moveDisplay(state.candidateMoveId).name} · fora do cálculo`});
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void controller.calculate();
  }

  function setAllStats(group: 'ivs' | 'evs', value: string) {
    for (const stat of DAMAGE_STATS) controller.updateStat(group, stat, value);
  }

  function statGroup(group: 'ivs' | 'evs') {
    const isIv = group === 'ivs';
    return (
      <fieldset className={`${styles.statGroup} real-stat-group`}>
        <legend>{isIv ? 'Potencial · 0–31' : 'Pontos de treino · 0–252, soma até 510'}</legend>
        <div className={styles.presets}>
          {isIv ? (
            <>
              <Button variant="quiet" className={styles.presetButton} onPress={() => setAllStats('ivs', '31')}>
                31 em todos
              </Button>
              <Button variant="quiet" className={styles.presetButton} onPress={() => setAllStats('ivs', '0')}>
                0 em todos
              </Button>
            </>
          ) : (
            <>
              <Button variant="quiet" className={styles.presetButton} onPress={() => setAllStats('evs', '0')}>
                Zerar
              </Button>
              <span className={styles.evTotal} data-over={evTotal > 510 ? 'true' : undefined}>
                Soma {evTotal}/510
              </span>
            </>
          )}
        </div>
        <div className={styles.statGrid}>
          {DAMAGE_STATS.map((stat) => {
            const statId = `${ids}-${isIv ? 'iv' : 'ev'}-${stat}`;
            return (
              <div className={styles.formField} key={`${group}-${stat}`}>
                <label htmlFor={statId}>{DAMAGE_STAT_LABELS[stat]}</label>
                <input
                  id={statId}
                  type="number"
                  min="0"
                  max={isIv ? '31' : '252'}
                  step="1"
                  value={state.target[group][stat]}
                  onChange={(event) => controller.updateStat(group, stat, event.target.value)}
                  disabled={calculating}
                />
              </div>
            );
          })}
        </div>
      </fieldset>
    );
  }

  function differenceLine(current: {min: number; max: number}, candidate: {min: number; max: number; moveId: string}) {
    const deltaMin = candidate.min - current.min;
    const deltaMax = candidate.max - current.max;
    const name = moveDisplay(candidate.moveId).name;
    const low = Math.min(Math.abs(deltaMin), Math.abs(deltaMax));
    const high = Math.max(Math.abs(deltaMin), Math.abs(deltaMax));
    if (deltaMin === 0 && deltaMax === 0) return {tone: 'neutral', text: 'Mesmo dano nos dois golpes.'};
    if (deltaMin >= 0 && deltaMax >= 0) return {tone: 'gain', text: `${name} causa ${low}–${high} HP a mais.`};
    if (deltaMin <= 0 && deltaMax <= 0) return {tone: 'loss', text: `${name} causa ${low}–${high} HP a menos.`};
    return {tone: 'mixed', text: `Diferença do candidato: ${signed(deltaMin)} a ${signed(deltaMax)} HP.`};
  }

  const team = (
    <section className={styles.panel} data-column="time" aria-label="Seu time">
      <h3 className={styles.cap}>Seu time</h3>
      <ol className={styles.team}>
        {party.map(({member, slot}) => {
          const memberSpecies = speciesDisplay(member.speciesId, member.formId);
          const selected = member.uuid === individual.uuid;
          return (
            <li key={member.uuid}>
              <button
                type="button"
                className={styles.member}
                aria-pressed={selected}
                aria-label={`${memberSpecies.name}, ${member.level === null ? 'nível desconhecido' : `nível ${member.level}`}${selected ? ', atacante escolhido' : ''}`}
                onClick={() => onSelectIndividual(member.uuid)}
              >
                <span className={styles.memberArt}>
                  <PokemonArtwork speciesId={member.speciesId} formId={member.formId} shiny={member.shiny === true} variant="fill" />
                </span>
                <span className={styles.memberText}>
                  <strong>{memberSpecies.name}</strong>
                  <small>{member.level === null ? 'Nv. ?' : `Nv. ${member.level}`}</small>
                </span>
                <span className={styles.memberMark} data-on={selected ? 'true' : undefined} aria-hidden="true">
                  {selected ? <Check weight="bold" /> : <i>{slot + 1}</i>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );

  const band = (
    <section className={styles.band} aria-label="Confronto">
      <div className={styles.fighter}>
        <span className={styles.fighterArt}>
          <PokemonArtwork
            speciesId={individual.speciesId}
            formId={individual.formId}
            shiny={individual.shiny === true}
            variant="collection"
          />
        </span>
        <span className={styles.fighterText}>
          <strong>{actor.name}</strong>
          <span className={styles.fighterTypes}>
            {actor.types.map((type) => (
              <TypeBadge key={type} type={type} size="sm" />
            ))}
            <small>{individual.level === null ? 'Nv. ?' : `Nv. ${individual.level}`}</small>
          </span>
          <span className={styles.itemText}>
            {individual.observed.heldItem !== null && <ItemIcon itemDexId={dexId(individual.observed.heldItem)} />}
            <span>
              {individual.observed.heldItem === null
                ? 'Item não registrado no save'
                : `Item: ${itemLabel(individual.observed.heldItem)} · entra no cálculo`}
            </span>
          </span>
        </span>
      </div>
      <PokeBallMark className={styles.versus} />
      <div className={`${styles.fighter} ${styles.targetFighter}`}>
        {target ? (
          <>
            <span className={styles.fighterArt}>
              <PokemonArtwork speciesId={targetSpeciesId ?? ''} formId="normal" variant="collection" />
            </span>
            <span className={styles.fighterText}>
              <strong>{target.name}</strong>
              <span className={styles.fighterTypes}>
                {target.types.map((type) => (
                  <TypeBadge key={type} type={type} size="sm" />
                ))}
                {targetLevel !== null && <small>Nv. {targetLevel}</small>}
              </span>
            </span>
          </>
        ) : (
          <span className={styles.fighterText}>
            <strong>Escolha o alvo</strong>
            <small>Busque pelo nome em Pokémon, ao lado.</small>
          </span>
        )}
      </div>
    </section>
  );

  const batchBySlot = new Map(state.batch.map((entry) => [entry.slotIndex, entry.result]));
  const equippedRows = individual.equippedMoves.slice(0, 4).map((move, index) => ({
    key: `equipped-${index}`,
    role: index === state.currentSlotIndex ? ('current' as const) : ('equipped' as const),
    caption: `Equipado ${index + 1}`,
    moveId: move.id,
    pp: move.pp,
    ppUps: move.ppUps,
    supported: damageMoveSupported(move.id),
    damage: batchBySlot.get(index)?.current ?? (index === state.currentSlotIndex ? (state.result?.current ?? null) : null),
  }));
  const candidateRow =
    state.candidateMoveId === ''
      ? null
      : {
          key: 'candidate',
          role: 'candidate' as const,
          caption: 'Comparado',
          moveId: state.candidateMoveId,
          pp: null,
          ppUps: candidateMove?.ppUps ?? null,
          supported: candidateSupported,
          damage: state.result?.candidate ?? null,
        };
  const rows = candidateRow === null ? equippedRows : [...equippedRows, candidateRow];

  const diff = result ? differenceLine(result.current, result.candidate) : null;

  const moves = (
    <section className={`${styles.panel} ${styles.movesPanel}`} data-column="golpes" aria-label="Golpes comparados">
      <div className={styles.movesHead}>
        <h3 className={styles.cap}>Golpes de {actor.name}</h3>
        {result && (
          <span className={styles.targetHp}>
            Alvo: {target?.name ?? '—'} · {result.current.targetHP} HP
          </span>
        )}
      </div>
      <ul className={`${styles.hits}${result ? ' real-damage-ranges' : ''}`}>
        {rows.map((row, index) => {
          const display = moveDisplay(row.moveId);
          const efficacy = damageEfficacy(display.type, display.category, target?.types ?? []);
          const percent = row.damage ? damagePercentRange(row.damage.min, row.damage.max, row.damage.targetHP) : null;
          return (
            <li key={row.key} className={styles.hit} data-role={row.role} data-move-id={row.moveId} style={{'--i': index} as CSSProperties}>
              <span className={styles.hitMove}>
                <span className={styles.hitCaption}>{row.caption}</span>
                <RichTip className={styles.hitTip} label={`${display.name}: ficha do golpe`} content={<MoveCardTip moveId={row.moveId} />}>
                  <MoveChip
                    name={display.name}
                    type={display.type}
                    category={display.category}
                    power={movePowerLabel(row.moveId, display.power)}
                    variant="tile"
                  >
                    <MoveMeta pp={row.pp} ppUps={row.ppUps} accuracy={damageMoveAccuracy(row.moveId)} />
                  </MoveChip>
                </RichTip>
              </span>
              <span className={styles.efficacy} data-tone={target ? efficacy.tone : 'neutral'}>
                {target ? (
                  <>
                    {efficacy.label}
                    {efficacy.factor !== 1 && <TypeMultiplier value={efficacy.factor as 0 | 0.25 | 0.5 | 2 | 4} />}
                  </>
                ) : (
                  'Escolha o alvo'
                )}
              </span>
              <span className={styles.damageCell}>
                {!row.supported ? (
                  <span className={styles.hint}>Fora do cálculo</span>
                ) : display.category === 'Status' ? (
                  <span className={styles.hint}>Não causa dano</span>
                ) : percent && row.damage ? (
                  <>
                    <strong>
                      {percent.text} <small>do HP</small>
                    </strong>
                    <HpBar
                      mode="damage"
                      total={100}
                      minDamage={percent.minPercent}
                      maxDamage={percent.maxPercent}
                      label={`Tira ${percent.text} do HP de ${target?.name ?? 'quem recebe'}`}
                    />
                    <span className={styles.hpExact}>
                      {row.damage.min}–{row.damage.max} HP
                    </span>
                  </>
                ) : calculating ? (
                  <span className={styles.damageSkeleton} aria-hidden="true" />
                ) : (
                  <span className={styles.hint}>{view.confirmationBlocker ? 'Confirme a batalha ao lado' : 'Calcule para ver o dano'}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <div className={styles.pickers}>
        <div className={styles.pickerGroup}>
          <span className={styles.pickerLabel}>Golpe equipado</span>
          <MovePicker
            variant="chip"
            label={SLOT_LABEL}
            items={slotItems}
            selectedKey={String(state.currentSlotIndex)}
            onSelectionChange={(key) => controller.selectSlot(Number(key))}
            isDisabled={calculating}
          />
        </div>
        <Select
          className={styles.candidateSelect}
          label="Comparar com"
          options={candidateOptions}
          value={candidateSupported ? state.candidateMoveId : state.candidateMoveId || null}
          onChange={(value) => controller.selectCandidate(value ?? '')}
          placeholder={view.candidateMoves.length === 0 ? 'Nenhum golpe aprendido compatível' : 'Escolha um golpe aprendido'}
          isDisabled={calculating || view.candidateMoves.length === 0}
          emptyMessage="Nenhum golpe aprendido compatível."
        />
      </div>
      {diff && (
        <div ref={resultRef} className={`${styles.resultStrip} real-damage-result`} aria-live="polite">
          <span className={styles.diff} data-tone={diff.tone}>
            {diff.text}
          </span>
        </div>
      )}
      <Disclosure headingLevel={4} title="Como calculamos" isExpanded={limitsOpen} onExpandedChange={setLimitsOpen}>
        <p className={`${styles.limits} real-damage-limits`}>
          É uma estimativa de 1 contra 1, só quando o golpe acerta. Não entram precisão, crítico, efeitos secundários, nocaute, turnos
          futuros ou recomendação. O app não detecta a versão do servidor e considera o campo neutro: sem clima, terreno, telas, salas,
          troca de habilidade, boosts ou Terastal. A conta segue o catálogo do modpack ativo e as regras do Showdown que vêm com o app; a
          captura é uma leitura local do save e pode mudar depois.
        </p>
      </Disclosure>
    </section>
  );

  const inputs = (
    <fieldset className={`${styles.inputs} real-damage-inputs`} data-column="ajustes" disabled={calculating}>
      <legend className={styles.visuallyHidden}>Alvo e situação da batalha</legend>
      <ComboBox
        className={styles.formField}
        label="Pokémon"
        options={speciesOptions}
        selectedKey={selectedSpeciesAvailable ? state.target.speciesId : null}
        onSelectionChange={(key) => controller.updateTarget({speciesId: key ?? ''})}
        inputValue={speciesQuery}
        onInputChange={setSpeciesQuery}
        placeholder="Buscar pelo nome"
        emptyMessage="Nenhum Pokémon encontrado."
        isDisabled={calculating}
      />
      {!selectedSpeciesAvailable && state.target.speciesId && (
        <p className={styles.unknownSelection} role="status">
          O Pokémon escolhido antes não está no catálogo compatível. Escolha outro para continuar.
        </p>
      )}
      <div className={styles.twoFields}>
        <div className={styles.formField}>
          <label htmlFor={levelId}>Nível</label>
          <input
            id={levelId}
            type="number"
            min="1"
            max="100"
            step="1"
            value={state.target.level}
            onChange={(event) => controller.updateTarget({level: event.target.value})}
            disabled={calculating}
          />
        </div>
        <Select
          className={styles.formField}
          label="Natureza"
          options={natureOptions}
          value={state.target.nature || null}
          onChange={(value) => controller.updateTarget({nature: value ?? ''})}
          placeholder="Escolha"
          isDisabled={calculating}
        />
      </div>
      <div className={styles.training}>
        <span className={styles.fieldLabel}>Treino dele</span>
        <SegmentedControl
          label="Treino dele"
          options={DAMAGE_TRAINING_OPTIONS}
          value={view.training}
          onChange={(training) => controller.applyTraining(training)}
          isDisabled={calculating}
          className={styles.trainingControl}
        />
      </div>
      <Disclosure headingLevel={4} title="Ajustar à mão" isExpanded={manualOpen} onExpandedChange={setManualOpen}>
        <div className={styles.manual}>
          <Select
            className={styles.formField}
            label="Habilidade"
            options={abilityOptions}
            value={abilityOptions.some((option) => option.key === state.target.ability) ? state.target.ability : null}
            onChange={(value) => controller.updateTarget({ability: value ?? ''})}
            placeholder={selectedSpeciesAvailable ? 'Escolha' : 'Escolha o Pokémon primeiro'}
            isDisabled={!selectedSpeciesAvailable || calculating}
            emptyMessage="Nenhuma habilidade mapeada para este Pokémon."
          />
          {statGroup('ivs')}
          {statGroup('evs')}
        </div>
      </Disclosure>
      <section className={styles.situation} aria-label="Situação da batalha">
        <div className={styles.situationHead}>
          <h4>Situação da batalha</h4>
          <span>
            {confirmedCount}/{DAMAGE_CONFIRMATION_KEYS.length}
          </span>
        </div>
        <fieldset className={`${styles.confirmations} real-confirmations`}>
          <legend className={styles.visuallyHidden}>Situação da batalha</legend>
          {DAMAGE_CONFIRMATION_KEYS.map((key) => {
            const copy = damageConfirmationCopy(key, individual.observed.heldItem);
            const description = key === 'actorBaselineConfirmed' ? copy.detail : undefined;
            return (
              <Checkbox
                key={key}
                description={description}
                isSelected={state.confirmations[key]}
                isDisabled={calculating}
                onChange={(checked) => controller.updateConfirmation(key, checked)}
              >
                {copy.label}
              </Checkbox>
            );
          })}
        </fieldset>
      </section>
      {view.profileBlocker && (
        <p className={`${styles.blockerText} real-damage-blocker`} role="status">
          Para habilitar: {view.profileBlocker}.
        </p>
      )}
      {view.confirmationBlocker && !view.profileBlocker && (
        <p className={`${styles.blockerText} real-damage-blocker`} role="status">
          Marque toda a situação da batalha para habilitar o cálculo.
        </p>
      )}
      {state.error && (
        <StatusMessage tone="error" title="O cálculo não foi concluído" className={`${styles.error} real-damage-error`}>
          {state.error} Atualize o save se os arquivos mudaram.
        </StatusMessage>
      )}
      <div className={`${styles.actions} real-damage-actions`}>
        <Button variant="primary" type="submit" isDisabled={!view.ready}>
          {calculating ? 'Calculando…' : 'Calcular o dano'}
        </Button>
        <span>Estimativa de 1 contra 1</span>
      </div>
    </fieldset>
  );

  return (
    <section className={`${styles.planner} real-damage-planner`} aria-labelledby={`${ids}-title`} aria-busy={calculating}>
      <h3 id={`${ids}-title`} className={styles.visuallyHidden}>
        Calcular dano com este Pokémon
      </h3>
      {view.blocker ? (
        <div className={styles.blockedLayout}>
          {team}
          <section className={styles.battle} aria-label="Painel de batalha">
            <StatusMessage tone="info" title="Cálculo indisponível" className={`${styles.blocker} real-damage-blocker`}>
              {view.blocker}.
            </StatusMessage>
            <p className={styles.blockedHint}>Escolha outro Pokémon na equipe para calcular.</p>
          </section>
        </div>
      ) : (
        <form className={`${styles.layout} real-damage-form`} data-screen="dano" onSubmit={submit} noValidate>
          {team}
          <section className={styles.battle} data-column="confronto" aria-label="Painel de batalha">
            {band}
            {moves}
          </section>
          {inputs}
        </form>
      )}
    </section>
  );
}
