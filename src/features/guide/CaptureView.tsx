import type {CSSProperties} from 'react';
import {useState} from 'react';
import {Check, X} from '@phosphor-icons/react';
import {speciesDisplay} from '../../domain/dex';
import type {CapturePlanResult, CaptureSuggestion} from '../../platform/api';
import {BiomeIcon, Button, PokemonArtwork, StatusMessage, TypeIcon, typeColorVar, typeInkVar, typeLabel} from '../../ui';
import {
  captureBucketLabel,
  captureCatchableLabel,
  captureLevelRangeLabel,
  captureRequirementLabel,
  captureRequirementStatusLabel,
  captureRequirementTone,
} from './capture-model';
import styles from './CaptureView.module.css';
import type {CapturePlanController} from './useCapturePlan';

export interface CaptureViewProps {
  captures: CapturePlanController;
  opponents: CapturePlanResult['opponents'];
  focusOpponentId: string | null;
}

function LevelBar({suggestion, referenceLevel}: {suggestion: CaptureSuggestion; referenceLevel: number}) {
  const min = 1;
  const max = Math.max(suggestion.levelMax + 5, referenceLevel + 5);
  const x = (level: number) => ((level - min) / (max - min)) * 100;
  return (
    <div
      className={styles.levelBar}
      role="img"
      aria-label={`Aparece do nível ${suggestion.levelMin} ao ${suggestion.levelMax}; você está no ${referenceLevel}.`}
    >
      <span
        className={styles.levelRange}
        style={{left: `${x(suggestion.levelMin)}%`, width: `${x(suggestion.levelMax) - x(suggestion.levelMin)}%`}}
      />
      <u style={{left: `${x(referenceLevel)}%`}} />
    </div>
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
            <em className={styles.artBadge} data-overlap="ok">
              {suggestion.stages[0].level}
            </em>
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
              <span key={opponent.id} className={styles.coverArt}>
                <PokemonArtwork speciesId={opponent.speciesId} formId="normal" variant="fill" />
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
  const replacedName = speciesDisplay(replaced.speciesId, 'normal').name;
  const chartY = (wins: number) => 94 - (wins / Math.max(1, selected.total)) * 88;
  // Com valores quase iguais os números se encostam: separa na vertical, mantendo os dois no eixo do início.
  const outTodayY = chartY(replaced.winsToday);
  const inTodayY = chartY(selected.winsToday);
  const closeToday = Math.abs(outTodayY - inTodayY) < 18;
  const outTodayTop = Math.max(4, Math.min(96, outTodayY + (closeToday ? (outTodayY <= inTodayY ? -9.5 : 9.5) : 0)));
  const inTodayTop = Math.max(4, Math.min(96, inTodayY + (closeToday ? (outTodayY <= inTodayY ? 9.5 : -9.5) : 0)));
  const closeHorizon = Math.abs(chartY(replaced.winsHorizon) - chartY(selected.winsHorizon)) < 12;
  const outArtX = closeHorizon ? 87 : 92;
  const inArtX = closeHorizon ? 96 : 92;
  const style = {
    '--c1': typeColorVar(selectedSpecies.types[0] ?? null),
    '--c2': typeColorVar(selectedSpecies.types[1] ?? selectedSpecies.types[0] ?? null),
  } as CSSProperties;
  const detailBiomes = [...new Map(selected.spawns.map((spawn) => [spawn.biomeIds[0] ?? spawn.biomes[0], spawn])).values()];

  const groups: Array<{key: 'growing' | 'ready'; title: string; items: CaptureSuggestion[]}> = [
    {key: 'growing', title: 'Crescem com você', items: result.growing},
    {key: 'ready', title: 'Já chegam fortes', items: result.ready},
  ];

  return (
    <div className={styles.captures} data-screen="captures">
      <div className={styles.left} data-column="lista">
        {groups.map((group) =>
          group.items.length === 0 ? null : (
            <section key={group.key} className={styles.group} aria-label={group.title}>
              <h4>{group.title}</h4>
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
        <div className={styles.detailBanner} style={style}>
          <div className={styles.evolutionLine}>
            <div>
              <PokemonArtwork speciesId={selected.speciesId} formId="normal" variant="fill" />
              <span>{selectedSpecies.name}</span>
            </div>
            {selected.stages.map((stage) => (
              <div key={stage.speciesId}>
                <i data-overlap="ok">{stage.level}</i>
                <PokemonArtwork speciesId={stage.speciesId} formId="normal" variant="fill" />
                <span>{speciesDisplay(stage.speciesId, 'normal').name}</span>
              </div>
            ))}
          </div>
          <div className={styles.types}>
            {selectedSpecies.types.map((type) => (
              <span key={type} className={styles.typeDot} style={{background: typeColorVar(type), color: typeInkVar(type)}}>
                <TypeIcon type={type} label={typeLabel(type)} className={styles.typeIcon} />
              </span>
            ))}
          </div>
        </div>

        <section className={styles.replace} aria-label={`No lugar do ${replacedName}`}>
          <h4>No lugar do {replacedName}</h4>
          <div
            className={styles.chart}
            role="img"
            aria-label={`${replacedName}: ${replaced.winsToday} hoje e ${replaced.winsHorizon} no horizonte; ${selectedSpecies.name}: ${selected.winsToday} hoje e ${selected.winsHorizon} no horizonte.`}
          >
            <svg className={styles.chartLines} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <line x1="8" y1={chartY(replaced.winsToday)} x2={outArtX} y2={chartY(replaced.winsHorizon)} className={styles.chartOutLine} />
              <line x1="8" y1={chartY(selected.winsToday)} x2={inArtX} y2={chartY(selected.winsHorizon)} className={styles.chartInLine} />
            </svg>
            <span className={styles.chartNumber} data-tone="out" style={{left: '8%', top: `${outTodayTop}%`}}>
              {replaced.winsToday}
            </span>
            <span className={styles.chartNumber} data-tone="in" style={{left: '8%', top: `${inTodayTop}%`}}>
              {selected.winsToday}
            </span>
            <span
              className={styles.chartArt}
              style={{left: `${outArtX}%`, top: `${chartY(replaced.winsHorizon)}%`}}
              data-tooltip={`${replacedName} no horizonte`}
            >
              <PokemonArtwork speciesId={replaced.speciesId} formId="normal" variant="fill" />
            </span>
            <span
              className={styles.chartArt}
              data-tone="in"
              style={{left: `${inArtX}%`, top: `${chartY(selected.winsHorizon)}%`}}
              data-tooltip={`${selectedSpecies.name} no horizonte`}
            >
              <PokemonArtwork speciesId={selected.speciesId} formId="normal" variant="fill" />
            </span>
            <span className={styles.chartAxis} style={{left: '8%'}}>
              hoje
            </span>
            <span className={styles.chartAxis} style={{left: '92%'}}>
              horizonte
            </span>
          </div>
        </section>

        <section
          className={styles.where}
          aria-label={`Onde aparece · ${captureLevelRangeLabel({levelMin: selected.levelMin, levelMax: selected.levelMax})}`}
        >
          <h4>Onde aparece · {captureLevelRangeLabel({levelMin: selected.levelMin, levelMax: selected.levelMax})}</h4>
          <div className={styles.whereRow}>
            {detailBiomes.slice(0, 4).map((spawn) => (
              <BiomeIcon
                key={`${spawn.biomeIds[0] ?? ''}-${spawn.biomes.join()}-${spawn.levelMin}`}
                id={spawn.biomeIds[0] ?? ''}
                text={spawn.biomes[0]}
              />
            ))}
            <span className={styles.rarity}>{captureBucketLabel(selected.spawns[0]?.bucket ?? 'common')}</span>
          </div>
        </section>

        <div className={styles.result}>
          <p>
            <strong>{selected.coveredWith}</strong> dos {selected.total} adversários vencidos com ele na equipe
          </p>
          {selected.catchable !== 'depende-do-nível' && (
            <span className={styles.catchStatus} data-status={selected.catchable}>
              {captureCatchableLabel(selected.catchable)}
            </span>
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
