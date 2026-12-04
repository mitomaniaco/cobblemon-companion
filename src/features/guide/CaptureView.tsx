import type {CSSProperties} from 'react';
import {Fragment, useState} from 'react';
import {Check, MoonStars, Sun, Sword, TrendUp, Waves, X} from '@phosphor-icons/react';
import {speciesDisplay} from '../../domain/dex';
import type {CapturePlanResult, CaptureSuggestion} from '../../platform/api';
import {
  BiomeIcon,
  Button,
  PokeBallMark,
  PokemonArtwork,
  StatusMessage,
  StrengthRing,
  TypeIcon,
  typeColorVar,
  typeInkVar,
  typeLabel,
} from '../../ui';
import {
  captureBucketLabel,
  captureCatchableLabel,
  captureLevelRangeLabel,
  captureRequirementLabel,
  captureRequirementStatusLabel,
  captureRequirementTone,
} from './capture-model';
import styles from './CaptureView.module.css';
import {EventBadge} from './EventBadge';
import type {CapturePlanController} from './useCapturePlan';

export interface CaptureViewProps {
  captures: CapturePlanController;
  opponents: CapturePlanResult['opponents'];
  focusOpponentId: string | null;
}

/** Faixa de nível em que a espécie nasce; em verde, o trecho que o jogador consegue capturar agora. */
function LevelBar({suggestion, referenceLevel, big = false}: {suggestion: CaptureSuggestion; referenceLevel: number; big?: boolean}) {
  const max = Math.max(suggestion.levelMax, referenceLevel) + 5;
  const x = (level: number) => `${((level - 1) / (max - 1)) * 100}%`;
  const width = (from: number, to: number) => `${(Math.max(0, to - from) / (max - 1)) * 100}%`;
  const {levelMin, levelMax, evaluatedLevel} = suggestion;
  const label = `Aparece do Nv. ${levelMin} ao ${levelMax}; em verde, até o ${evaluatedLevel}, os que você pode capturar.`;
  return (
    <div className={styles.levelBar} data-big={big ? 'true' : undefined} role="img" aria-label={label} data-tooltip={label}>
      <i data-far="true" style={{left: x(levelMin), width: width(levelMin, levelMax)}} />
      <i style={{left: x(levelMin), width: width(levelMin, Math.min(levelMax, evaluatedLevel))}} />
      <u style={{left: x(referenceLevel)}} />
      {big && (
        <>
          <small style={{left: x(levelMin)}}>{levelMin}</small>
          {levelMax > levelMin && <small style={{left: x(levelMax)}}>{levelMax}</small>}
          <small data-you="true" style={{left: x(referenceLevel)}}>
            <PokeBallMark variant="filled" />
            {referenceLevel}
          </small>
        </>
      )}
    </div>
  );
}

const DAY_TIMES = /day|morning|noon|^5000|^11000/;
const NIGHT_TIMES = /night|dusk|midnight|^17000/;

/** Horário (sol e lua), água e raridade da espécie, só com ícones e a dica de cada um. */
function SpawnConditions({spawns}: {spawns: CaptureSuggestion['spawns']}) {
  const day = spawns.some((spawn) => spawn.time === null || DAY_TIMES.test(spawn.time));
  const night = spawns.some((spawn) => spawn.time === null || NIGHT_TIMES.test(spawn.time));
  const bucket = spawns[0]?.bucket ?? 'common';
  const gems = 4 - ['common', 'uncommon', 'rare', 'ultra-rare'].indexOf(bucket);
  const dayLabel = day ? 'Aparece de dia' : 'Não aparece de dia';
  const nightLabel = night ? 'Aparece à noite' : 'Não aparece à noite';
  return (
    <span className={styles.conditions}>
      <span role="img" aria-label={dayLabel} data-tooltip={dayLabel} data-off={day ? undefined : 'true'}>
        <Sun weight="fill" />
      </span>
      <span role="img" aria-label={nightLabel} data-tooltip={nightLabel} data-off={night ? undefined : 'true'}>
        <MoonStars weight="fill" />
      </span>
      {spawns[0]?.position === 'submerged' && (
        <span role="img" aria-label="Dentro da água" data-tooltip="Dentro da água">
          <Waves weight="fill" />
        </span>
      )}
      <span className={styles.gems} role="img" aria-label={captureBucketLabel(bucket)} data-tooltip={captureBucketLabel(bucket)}>
        {[1, 2, 3, 4].map((gem) => (
          <i key={gem} data-on={gem <= gems ? 'true' : undefined} />
        ))}
      </span>
    </span>
  );
}

function SuggestionCard({
  suggestion,
  result,
  selected,
  onSelect,
  opponents,
}: {
  suggestion: CaptureSuggestion;
  result: CapturePlanResult;
  selected: boolean;
  onSelect(): void;
  opponents: CapturePlanResult['opponents'];
}) {
  const species = speciesDisplay(suggestion.speciesId, 'normal');
  const final = suggestion.stages.at(-1)?.speciesId ?? suggestion.speciesId;
  const filled = suggestion.fillsOpponentIds
    .map((id) => opponents.find((opponent) => opponent.id === id))
    .filter((opponent): opponent is NonNullable<typeof opponent> => opponent !== undefined)
    .slice(0, 3);
  const biomes = [...new Map(suggestion.spawns.map((spawn) => [spawn.biomeIds[0] ?? spawn.biomes[0], spawn])).values()];
  const style = {
    '--c1': typeColorVar(species.types[0] ?? null),
    '--c2': typeColorVar(species.types[1] ?? species.types[0] ?? null),
  } as CSSProperties;
  return (
    <li className={styles.cardItem}>
      <button type="button" className={styles.card} style={style} aria-pressed={selected} onClick={onSelect}>
        <span className={styles.art} data-pair={suggestion.stages.length > 0 ? 'true' : undefined}>
          <PokemonArtwork speciesId={suggestion.speciesId} formId="normal" variant="fill" />
          {suggestion.stages.length > 0 && (
            <span className={styles.artFinal}>
              <PokemonArtwork speciesId={final} formId="normal" variant="fill" />
            </span>
          )}
          {suggestion.stages.length > 0 && (
            <span className={styles.artBadge} data-overlap="ok">
              <EventBadge
                event={{
                  kind: 'level',
                  level: suggestion.stages[0].level,
                  missing: Math.max(0, suggestion.stages[0].level - suggestion.evaluatedLevel),
                }}
              />
            </span>
          )}
        </span>
        <span className={styles.cardName}>
          <strong data-pokemon-name>{species.name}</strong>
          <span className={styles.cardTypes}>
            {species.types.map((type) => (
              <span key={type} className={styles.typeDot} style={{background: typeColorVar(type), color: typeInkVar(type)}}>
                <TypeIcon type={type} label={typeLabel(type)} className={styles.typeIcon} />
              </span>
            ))}
          </span>
        </span>
        <LevelBar suggestion={suggestion} referenceLevel={result.referenceLevel} />
        <span className={styles.cardFooter}>
          <span className={styles.biomes}>
            {biomes.slice(0, 3).map((spawn) => (
              <BiomeIcon key={spawn.biomes.join()} id={spawn.biomeIds[0] ?? ''} text={spawn.biomes[0]} variant="icon" />
            ))}
          </span>
          <span className={styles.covers}>
            {filled.map((opponent) => (
              <span
                key={opponent.id}
                className={styles.coverArt}
                data-tooltip={`Vence ${speciesDisplay(opponent.speciesId, 'normal').name}, e hoje ninguém da equipe vence`}
              >
                <PokemonArtwork speciesId={opponent.speciesId} formId="normal" variant="fill" />
                <Check weight="bold" aria-hidden="true" />
              </span>
            ))}
          </span>
        </span>
      </button>
    </li>
  );
}

export function CaptureView({captures, opponents, focusOpponentId}: CaptureViewProps) {
  const result = captures.result;
  const [chosenSpecies, setChosenSpecies] = useState<string | null>(null);
  if (captures.phase === 'error') {
    return (
      <div className={styles.state}>
        <StatusMessage tone="error" title="As capturas não foram calculadas">
          {captures.error}
        </StatusMessage>
        <Button variant="secondary" onPress={captures.request}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (result === null) {
    return (
      <div className={styles.state} aria-busy="true">
        <span className={styles.skeleton} />
        <span className={styles.skeleton} />
      </div>
    );
  }
  const all = [...result.growing, ...result.ready];
  if (all.length === 0) {
    const message =
      result.covered >= result.opponents.length
        ? 'Sua equipe já cobre bem a sua faixa.'
        : 'Nenhum Pokémon da sua faixa melhora a equipe agora.';
    return (
      <div className={styles.state}>
        <p>{message}</p>
        <Button variant="secondary" onPress={captures.request}>
          Recalcular
        </Button>
      </div>
    );
  }
  const focus = focusOpponentId === null ? null : all.find((suggestion) => suggestion.fillsOpponentIds.includes(focusOpponentId));
  const selected = all.find((suggestion) => suggestion.speciesId === chosenSpecies) ?? focus ?? all[0];
  const selectedSpecies = speciesDisplay(selected.speciesId, 'normal');
  const replaced = selected.replaces;
  const final = selected.stages.at(-1);
  // Quem sai aparece antes, quem entra depois: os anéis não se cobrem mesmo com valores iguais.
  const y = (wins: number) => 88 - (wins / Math.max(1, selected.total)) * 76;
  const lines = [
    ...(replaced === null
      ? []
      : [
          {
            tone: 'out',
            speciesId: replaced.speciesId,
            finalId: replaced.speciesId,
            from: 10,
            to: 74,
            today: replaced.winsToday,
            later: replaced.winsHorizon,
          },
        ]),
    {
      tone: 'in',
      speciesId: selected.speciesId,
      finalId: final?.speciesId ?? selected.speciesId,
      from: replaced === null ? 10 : 26,
      to: 90,
      today: selected.winsToday,
      later: selected.winsHorizon,
    },
  ];
  const replaceTitle = replaced === null ? 'Na vaga livre da party' : `No lugar do ${speciesDisplay(replaced.speciesId, 'normal').name}`;
  const gaps = selected.fillsOpponentIds
    .map((id) => result.opponents.find((opponent) => opponent.id === id))
    .filter((opponent): opponent is NonNullable<typeof opponent> => opponent !== undefined);
  const style = {
    '--c1': typeColorVar(selectedSpecies.types[0] ?? null),
    '--c2': typeColorVar(selectedSpecies.types[1] ?? selectedSpecies.types[0] ?? null),
  } as CSSProperties;
  const detailBiomes = [...new Map(selected.spawns.map((spawn) => [spawn.biomeIds[0] ?? spawn.biomes[0], spawn])).values()];

  const groups: Array<{key: 'growing' | 'ready'; title: string; items: CaptureSuggestion[]; Icon: typeof Sword}> = [
    {key: 'growing', title: 'Crescem com você', items: result.growing, Icon: TrendUp},
    {key: 'ready', title: 'Já chegam fortes', items: result.ready, Icon: Sword},
  ];

  return (
    <div className={styles.captures} data-screen="captures">
      <div className={styles.left} data-column="lista">
        {groups.map((group) =>
          group.items.length === 0 ? null : (
            <section key={group.key} className={styles.group} aria-label={group.title}>
              <h4>
                <group.Icon aria-hidden="true" />
                {group.title}
              </h4>
              <ul className={styles.cards}>
                {group.items.map((suggestion) => (
                  <SuggestionCard
                    key={suggestion.speciesId}
                    suggestion={suggestion}
                    result={result}
                    selected={suggestion.speciesId === selected.speciesId}
                    onSelect={() => setChosenSpecies(suggestion.speciesId)}
                    opponents={opponents}
                  />
                ))}
              </ul>
            </section>
          ),
        )}
      </div>

      <div className={styles.right} data-column="detalhe">
        <div className={styles.detailBanner} style={style} data-stages={selected.stages.length + 1}>
          {[{speciesId: selected.speciesId, level: null}, ...selected.stages].map((stage) => {
            const species = speciesDisplay(stage.speciesId, 'normal');
            return (
              <Fragment key={stage.speciesId}>
                {stage.level !== null && (
                  <EventBadge event={{kind: 'level', level: stage.level, missing: Math.max(0, stage.level - selected.evaluatedLevel)}} />
                )}
                <div className={styles.stage}>
                  <span className={styles.stageArt}>
                    <PokemonArtwork speciesId={stage.speciesId} formId="normal" variant="fill" />
                  </span>
                  <b>{species.name}</b>
                  <span className={styles.cardTypes}>
                    {species.types.map((type) => (
                      <span key={type} className={styles.typeDot} style={{background: typeColorVar(type), color: typeInkVar(type)}}>
                        <TypeIcon type={type} label={typeLabel(type)} className={styles.typeIcon} />
                      </span>
                    ))}
                  </span>
                </div>
              </Fragment>
            );
          })}
        </div>

        <section className={styles.replace} aria-label={replaceTitle}>
          <h4>
            {replaceTitle}
            <small>adversários vencidos, de {selected.total}</small>
          </h4>
          <div className={styles.chart}>
            <div className={styles.chartArea}>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {lines.map((line) => (
                  <line key={line.tone} x1={line.from} y1={y(line.today)} x2={line.to} y2={y(line.later)} data-tone={line.tone} />
                ))}
              </svg>
              {lines.flatMap((line) => [
                <span key={`${line.tone}-hoje`} style={{left: `${line.from}%`, top: `${y(line.today)}%`}} data-overlap="ok">
                  <StrengthRing
                    speciesId={line.speciesId}
                    formId="normal"
                    wins={line.today}
                    total={selected.total}
                    name={speciesDisplay(line.speciesId, 'normal').name}
                    when="hoje"
                  />
                </span>,
                <span key={`${line.tone}-depois`} style={{left: `${line.to}%`, top: `${y(line.later)}%`}} data-overlap="ok">
                  <StrengthRing
                    speciesId={line.finalId}
                    formId="normal"
                    wins={line.later}
                    total={selected.total}
                    name={speciesDisplay(line.finalId, 'normal').name}
                    when={`no Nv. ${result.horizonLevel}`}
                  />
                </span>,
              ])}
            </div>
            <div className={styles.chartAxis}>
              <small>hoje</small>
              <small>Nv. {result.horizonLevel}</small>
            </div>
          </div>
        </section>

        <section className={styles.where} aria-label="Onde aparece">
          <h4>
            Onde aparece
            <small>{captureLevelRangeLabel({levelMin: selected.levelMin, levelMax: selected.levelMax})}</small>
          </h4>
          <div className={styles.whereRow}>
            <span className={styles.biomes}>
              {detailBiomes.slice(0, 3).map((spawn) => (
                <BiomeIcon
                  key={`${spawn.biomeIds[0] ?? ''}-${spawn.biomes.join()}-${spawn.levelMin}`}
                  id={spawn.biomeIds[0] ?? ''}
                  text={spawn.biomes[0]}
                />
              ))}
            </span>
            <SpawnConditions spawns={selected.spawns} />
          </div>
          <LevelBar suggestion={selected} referenceLevel={result.referenceLevel} big />
        </section>

        <div className={styles.result}>
          {gaps.length > 0 && (
            <span className={styles.gaps}>
              {gaps.slice(0, 3).map((opponent) => (
                <span
                  key={opponent.id}
                  className={styles.coverArt}
                  data-tooltip={`Vence ${speciesDisplay(opponent.speciesId, 'normal').name}, e hoje ninguém da equipe vence`}
                >
                  <PokemonArtwork speciesId={opponent.speciesId} formId="normal" variant="fill" />
                  <Check weight="bold" aria-hidden="true" />
                </span>
              ))}
            </span>
          )}
          <strong>{selected.coveredWith}</strong>
          <p>dos {selected.total} adversários vencidos com ele na equipe</p>
          {selected.catchable === 'não verificado' && (
            <span className={styles.catchStatus}>{captureCatchableLabel(selected.catchable)}</span>
          )}
        </div>
        {selected.requirements.length > 0 && (
          <ul className={styles.requirements} aria-label="Requisitos para capturar">
            {selected.requirements.map((requirement) => (
              <li key={`${requirement.kind}-${requirement.text}`} data-tone={captureRequirementTone(requirement.status)}>
                {requirement.status === 'cumprido' ? (
                  <Check aria-hidden="true" />
                ) : requirement.status === 'pendente' ? (
                  <X aria-hidden="true" />
                ) : null}
                <span>
                  {captureRequirementLabel(requirement)}
                  {requirement.kind === 'nível' ? '' : ` · ${captureRequirementStatusLabel(requirement.status)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
