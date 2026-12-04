import {useMemo, useState} from 'react';
import type {CSSProperties} from 'react';
import {Check, X} from '@phosphor-icons/react';
import {moveDisplay, speciesDisplay} from '../../domain/dex';
import {defensiveMultipliers} from '../../domain/type-chart';
import {movePowerLabel} from '../../domain/move-power';
import type {CompanionApi, GuideMatchup, GuideResult, GuideTeamMember, PlayerIndividual} from '../../platform/api';
import {
  Button,
  Dialog,
  HpBar,
  MoveChip,
  MoveMeta,
  PokemonArtwork,
  RichTip,
  TypeBadge,
  TypeIcon,
  TypeMultiplier,
  typeColorVar,
  typeInkVar,
} from '../../ui';
import {bestResponder, efficacyView, moveRow, percentRangeLabel, verdictFacts, type EfficacyView, type MoveRow} from './matchup-model';
import styles from './MatchupView.module.css';
import {MoveCardTip} from './MoveTip';
import {moveText} from './texts';
import {useTrainerDetails} from './useTrainerDetails';

function TypeDots({types}: {types: readonly string[]}) {
  return (
    <>
      {types.map((type) => (
        <span key={type} className={styles.typeDot} style={{background: typeColorVar(type), color: typeInkVar(type)}}>
          <TypeIcon type={type} />
        </span>
      ))}
    </>
  );
}

function ResultMark({outcome}: {outcome: 'vence' | 'perde'}) {
  return (
    <span className={styles.wl} data-result={outcome} role="img" aria-label={outcome === 'vence' ? 'vence' : 'perde'}>
      {outcome === 'vence' ? <Check weight="bold" aria-hidden="true" /> : <X weight="bold" aria-hidden="true" />}
    </span>
  );
}

function orderedTeam(result: GuideResult): GuideTeamMember[] {
  const ordered = result.partyPlan.slots.flatMap((slot) => result.team.filter((member) => member.uuid === slot.uuid));
  return ordered.length > 0 ? ordered : result.team;
}

function teamTint(speciesId: string, formId: string | undefined): CSSProperties {
  const species = speciesDisplay(speciesId, formId ?? 'normal');
  return {
    '--c1': typeColorVar(species.types[0] ?? null),
    '--c2': typeColorVar(species.types[1] ?? species.types[0] ?? null),
  } as CSSProperties;
}

function Efficacy({view}: {view: EfficacyView}) {
  return (
    <span className={styles.eff} data-kind={view.kind}>
      <span>{view.label}</span>
      {view.value !== null && view.value !== 1 && <TypeMultiplier value={view.value as 0 | 0.25 | 0.5 | 1 | 2 | 4} />}
    </span>
  );
}

function DamageCell({row, incoming = false}: {row: Extract<MoveRow, {kind: 'damage'}>; incoming?: boolean}) {
  const label = percentRangeLabel(row.minPercent, row.maxPercent);
  return (
    <span className={styles.dmg}>
      <b>
        {label} <small>do HP</small>
      </b>
      <span className={incoming ? styles.incoming : undefined}>
        <HpBar
          mode="damage"
          total={100}
          minDamage={row.minPercent}
          maxDamage={row.maxPercent}
          label={`Tira ${label} do HP${incoming ? ' do seu Pokémon' : ' do adversário'}`}
        />
      </span>
    </span>
  );
}

function HitRow({row, index}: {row: MoveRow; index: number}) {
  const display = moveDisplay(row.moveId);
  const text = moveText(row.moveId);
  if (row.kind === 'blocked') {
    return (
      <li>
        <MoveChip
          name={display.name}
          type={display.type}
          category={display.category}
          power={movePowerLabel(row.moveId, display.power)}
          variant="tile"
        >
          <MoveMeta pp={text.pp} ppUps={null} accuracy={text.accuracy} />
        </MoveChip>
        <span className={styles.eff} data-kind="unknown">
          Sem cálculo
        </span>
        <span className={styles.dmg}>
          <b>—</b>
          <span className={styles.note}>{row.inCatalog ? 'Sem faixa de dano' : 'Fora do catálogo'}</span>
        </span>
      </li>
    );
  }
  if (row.kind === 'status') {
    return (
      <li>
        <MoveChip
          name={display.name}
          type={display.type}
          category={display.category}
          power={movePowerLabel(row.moveId, display.power)}
          variant="tile"
        >
          <MoveMeta pp={text.pp} ppUps={null} accuracy={text.accuracy} />
        </MoveChip>
        <span className={styles.eff} data-kind="status">
          Golpe de status
        </span>
        <span className={styles.dmg}>
          <b>—</b>
          <span className={styles.note}>não tira HP</span>
        </span>
      </li>
    );
  }
  return (
    <li data-best={row.best ? 'true' : undefined} data-move-id={row.moveId} style={{'--i': index} as CSSProperties}>
      <RichTip focusable={false} label={`${display.name}: ficha do golpe`} content={<MoveCardTip moveId={row.moveId} />}>
        <MoveChip
          name={display.name}
          type={display.type}
          category={display.category}
          power={movePowerLabel(row.moveId, display.power)}
          variant="tile"
        >
          <MoveMeta pp={text.pp} ppUps={null} accuracy={text.accuracy} />
        </MoveChip>
      </RichTip>
      <Efficacy view={row.efficacy} />
      <DamageCell row={row} />
    </li>
  );
}

export interface MatchupViewProps {
  api: () => CompanionApi;
  result: GuideResult;
  individuals: ReadonlyMap<string, PlayerIndividual>;
}

export function MatchupView({api, result, individuals}: MatchupViewProps) {
  const team = useMemo(() => orderedTeam(result), [result]);
  const trainerId = result.goal.kind === 'trainer' ? result.goal.trainerId : null;
  const details = useTrainerDetails(api, trainerId === null ? [] : [trainerId]);
  const detailEntry = trainerId === null ? undefined : details.get(trainerId);
  const detail = typeof detailEntry === 'object' ? detailEntry : null;

  const [memberChoice, setMemberChoice] = useState<string | null>(null);
  const [opponentChoice, setOpponentChoice] = useState<string | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);

  const member = team.find((entry) => entry.uuid === memberChoice) ?? team[0];
  const opponent = result.opponents.find((entry) => entry.id === opponentChoice) ?? result.opponents[0];
  if (!member || !opponent) return <p className={styles.empty}>Sem adversário para comparar.</p>;

  const individual = individuals.get(member.uuid);
  const matchup: GuideMatchup | undefined = member.matchups.find((entry) => entry.opponentId === opponent.id);
  const memberSpecies = speciesDisplay(member.speciesId, individual?.formId ?? 'normal');
  const opponentSpecies = speciesDisplay(opponent.speciesId, 'normal');
  const rows = member.moves
    .map((move) =>
      moveRow(
        move,
        matchup?.damage.find((entry) => entry.moveId === move.id),
        moveDisplay(move.id).category,
        matchup?.moveId ?? null,
      ),
    )
    .sort((left, right) => {
      const damage = (row: MoveRow) => (row.kind === 'damage' ? (row.minPercent + row.maxPercent) / 2 : -1);
      return damage(right) - damage(left);
    });
  const theirBest = matchup?.theirBest ?? null;
  const theirBestRow: MoveRow | null =
    theirBest === null
      ? null
      : (() => {
          const display = moveDisplay(theirBest.moveId);
          const chart = defensiveMultipliers(memberSpecies.types);
          const effectiveness = display.type === null ? null : (chart[display.type as keyof typeof chart] ?? null);
          return {
            kind: 'damage',
            moveId: theirBest.moveId,
            minPercent: theirBest.minPercent,
            maxPercent: theirBest.maxPercent,
            efficacy: efficacyView(effectiveness as Parameters<typeof efficacyView>[0]),
            level: 'little',
            best: false,
          };
        })();

  return (
    <div className={styles.view} data-screen="golpes">
      <section className={styles.column} data-column="time" aria-label="Seu time">
        <h2 className={styles.cap}>Seu time</h2>
        <ol className={styles.side}>
          {team.map((entry) => {
            const entryIndividual = individuals.get(entry.uuid);
            const species = speciesDisplay(entry.speciesId, entryIndividual?.formId ?? 'normal');
            const outcome = entry.matchups.find((item) => item.opponentId === opponent.id)?.outcome;
            return (
              <li key={entry.uuid} style={teamTint(entry.speciesId, entryIndividual?.formId)}>
                <button
                  type="button"
                  className={styles.sideButton}
                  aria-pressed={entry.uuid === member.uuid}
                  aria-label={`${species.name}, nível ${entry.level}${outcome ? `, ${outcome}` : ''}`}
                  onClick={() => setMemberChoice(entry.uuid)}
                >
                  <span className={styles.sideArt}>
                    <PokemonArtwork speciesId={entry.speciesId} formId={entryIndividual?.formId ?? 'normal'} variant="fill" />
                  </span>
                  <span className={styles.nm}>
                    <strong data-pokemon-name>{species.name}</strong>
                    <span>
                      <TypeDots types={species.types} /> Nv {entry.level}
                    </span>
                  </span>
                  {outcome && <ResultMark outcome={outcome} />}
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <div className={styles.center} data-column="confronto">
        <section className={styles.vs} aria-label="Veredito" style={teamTint(member.speciesId, individual?.formId)}>
          <span className={styles.vsArt}>
            <PokemonArtwork speciesId={member.speciesId} formId={individual?.formId ?? 'normal'} variant="fill" />
          </span>
          <div>
            <h3>{memberSpecies.name}</h3>
            <small>
              contra {opponentSpecies.name} · Nv {opponent.level}
            </small>
            <span className={styles.types}>
              {memberSpecies.types.map((type) => (
                <TypeBadge key={type} type={type} size="sm" />
              ))}
            </span>
          </div>
          {matchup ? (
            <dl className={styles.facts}>
              {verdictFacts(matchup, opponentSpecies.name).map((fact) => (
                <div key={fact.label} data-tone={fact.tone}>
                  <dt>{fact.label}</dt>
                  <dd>
                    {fact.label === 'Resultado' && <ResultMark outcome={matchup.outcome} />}
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className={styles.note}>Sem confronto calculado para este adversário.</p>
          )}
        </section>

        <h2 className={styles.cap}>Golpes de {memberSpecies.name}</h2>
        <ul className={styles.hits} aria-label="Lista de golpes">
          {rows.map((row, index) => (
            <HitRow key={row.moveId} row={row} index={index} />
          ))}
        </ul>

        {theirBestRow && (
          <>
            <h2 className={styles.cap}>Golpe mais forte de {opponentSpecies.name}</h2>
            <ul className={`${styles.hits} ${styles.back}`} aria-label={`Golpe mais forte de ${opponentSpecies.name}`}>
              <li>
                <MoveChip
                  name={moveDisplay(theirBestRow.moveId).name}
                  type={moveDisplay(theirBestRow.moveId).type}
                  category={moveDisplay(theirBestRow.moveId).category}
                  power={movePowerLabel(theirBestRow.moveId, moveDisplay(theirBestRow.moveId).power)}
                  variant="tile"
                >
                  <MoveMeta pp={moveText(theirBestRow.moveId).pp} ppUps={null} accuracy={moveText(theirBestRow.moveId).accuracy} />
                </MoveChip>
                <Efficacy view={(theirBestRow as Extract<MoveRow, {kind: 'damage'}>).efficacy} />
                <DamageCell row={theirBestRow as Extract<MoveRow, {kind: 'damage'}>} incoming />
              </li>
            </ul>
          </>
        )}
        <div className={styles.help}>
          <Button variant="quiet" onPress={() => setCalcOpen(true)}>
            Como calculamos
          </Button>
          <Dialog isOpen={calcOpen} onOpenChange={setCalcOpen} title="Como calculamos">
            <p className={styles.note}>
              Cada golpe é simulado com os atributos reais do seu Pokémon e do adversário, no nível atual, com o HP cheio e sem golpe
              crítico. A faixa vai do menor ao maior dano possível entre as variações do jogo, em % do HP do adversário. É uma estimativa de
              1 contra 1.
            </p>
          </Dialog>
        </div>
      </div>

      <section className={styles.column} data-column="adversario" aria-label="Adversário">
        <h2 className={styles.cap}>
          {detail?.name ?? (result.goal.kind === 'trainer' ? 'Treinador' : 'Treinadores')} <span>melhor resposta</span>
        </h2>
        <ol className={styles.side}>
          {result.opponents.map((entry) => {
            const best = bestResponder(result.team, entry.id);
            const bestIndividual = best ? individuals.get(best.uuid) : undefined;
            const species = speciesDisplay(entry.speciesId, 'normal');
            return (
              <li key={entry.id} style={teamTint(entry.speciesId, undefined)}>
                <button
                  type="button"
                  className={styles.sideButton}
                  aria-pressed={entry.id === opponent.id}
                  aria-label={`${species.name}, nível ${entry.level}${best ? `, melhor resposta ${speciesDisplay(best.speciesId, bestIndividual?.formId ?? 'normal').name}` : ''}`}
                  onClick={() => {
                    setOpponentChoice(entry.id);
                    if (best) setMemberChoice(best.uuid);
                  }}
                >
                  <span className={styles.sideArt}>
                    <PokemonArtwork speciesId={entry.speciesId} formId="normal" variant="fill" />
                  </span>
                  <span className={styles.nm}>
                    <strong data-pokemon-name>{species.name}</strong>
                    <span>
                      <TypeDots types={species.types} /> Nv {entry.level}
                    </span>
                  </span>
                  {best ? (
                    <span className={styles.ans} data-tooltip={`Melhor resposta: ${speciesDisplay(best.speciesId, 'normal').name}`}>
                      <PokemonArtwork speciesId={best.speciesId} formId={bestIndividual?.formId ?? 'normal'} variant="fill" />
                    </span>
                  ) : (
                    <ResultMark outcome="perde" />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
