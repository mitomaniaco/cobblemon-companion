import {describe, expect, it} from 'vitest';
import type {OutlookMember, OutlookResult} from '../src/platform/api';
import {boardCells, boardRows, captureSuggestionFor, idealLabel, nextBadge, selectedMember} from '../src/features/guide/outlook-model';

const opponent = (id: string) => ({id, speciesId: 'cobblemon:floatzel', level: 30});

const step = (kind: 'hoje' | 'evolução' | 'horizonte', level: number) => ({
  kind,
  speciesId: 'cobblemon:wingull',
  formId: 'normal',
  level,
  wins: 2,
  total: 4,
});

function member(patch: Partial<OutlookMember> & {uuid: string}): OutlookMember {
  return {
    fromPc: false,
    speciesId: 'cobblemon:wingull',
    formId: 'normal',
    level: 24,
    wins: [true, false, false, false],
    steps: [step('hoje', 24)],
    next: {kind: 'mantém', speciesId: 'cobblemon:wingull', formId: 'normal', level: 24, wins: 3, total: 4},
    stay: null,
    moves: [
      {moveId: 'cobblemon:watergun', averagePercent: 20, ideal: null},
      {moveId: null, averagePercent: null, ideal: null},
      {moveId: null, averagePercent: null, ideal: null},
      {moveId: null, averagePercent: null, ideal: null},
    ],
    ...patch,
  };
}

const result = (members: OutlookMember[]): OutlookResult => ({
  referenceLevel: 26,
  horizonLevel: 36,
  opponents: [opponent('o#0'), opponent('o#1'), opponent('o#2'), opponent('o#3')],
  members,
  covered: 2,
  excluded: [],
  assumptions: [],
  limits: [],
});

describe('boardCells', () => {
  it('separa vitória do selecionado, de outro membro e lacuna', () => {
    const first = member({uuid: 'a', wins: [true, false, false, false]});
    const second = member({uuid: 'b', wins: [false, true, false, true]});
    const cells = boardCells(result([first, second]), 'a');
    expect(cells.map((cell) => cell.state)).toEqual(['selected', 'covered', 'gap', 'covered']);
    expect(cells[3].winners).toEqual(['b']);
    expect(cells[2].winners).toEqual([]);
  });

  it('sem seleção salva usa o primeiro membro', () => {
    const cells = boardCells(result([member({uuid: 'a', wins: [true, true, false, false]})]), null);
    expect(cells.map((cell) => cell.state)).toEqual(['selected', 'selected', 'gap', 'gap']);
  });

  it('com outro total de adversários mantém 5 colunas e calcula as linhas', () => {
    expect(boardRows(30)).toBe(6);
    expect(boardRows(7)).toBe(2);
    expect(boardRows(0)).toBe(1);
  });
});

describe('nextBadge', () => {
  const nameOf = (speciesId: string) => (speciesId === 'cobblemon:pelipper' ? 'Pelipper' : 'Wingull');

  it('evolução vira selo de nível com quanto falta', () => {
    const badge = nextBadge(
      member({
        uuid: 'a',
        level: 24,
        next: {kind: 'evolui', speciesId: 'cobblemon:pelipper', formId: 'normal', level: 25, wins: 4, total: 4},
      }),
      nameOf,
    );
    expect(badge).toEqual({kind: 'level', level: 25, missing: 1});
  });

  it('item e condição mantêm o dado do motor; troca vira o nome do substituto', () => {
    expect(
      nextBadge(
        member({
          uuid: 'a',
          next: {kind: 'item', itemId: 'cobblemon:leaf_stone', speciesId: 'x', formId: 'normal', level: 24, wins: 1, total: 4},
        }),
        nameOf,
      ),
    ).toEqual({kind: 'item', itemId: 'cobblemon:leaf_stone'});
    expect(
      nextBadge(
        member({uuid: 'a', next: {kind: 'condição', text: 'amizade 160', speciesId: 'x', formId: 'normal', level: 24, wins: 1, total: 4}}),
        nameOf,
      ),
    ).toEqual({kind: 'condition', text: 'amizade 160'});
    expect(
      nextBadge(
        member({
          uuid: 'a',
          next: {kind: 'troca', uuid: 'pc', speciesId: 'cobblemon:pelipper', formId: 'normal', level: 30, wins: 4, total: 4},
        }),
        nameOf,
      ),
    ).toEqual({kind: 'swap', name: 'Pelipper'});
  });

  it('mantém vira o selo discreto', () => {
    expect(nextBadge(member({uuid: 'a'}), nameOf)).toEqual({kind: 'keep'});
  });
});

describe('idealLabel', () => {
  it('traduz a origem do golpe ideal', () => {
    const slot = (source: 'sabe' | 'nível' | 'evolução', level: number | null) =>
      ({moveId: 'x', averagePercent: 30, ideal: {moveId: 'y', averagePercent: 50, gainPercent: 20, source, level}}) as const;
    expect(idealLabel(slot('sabe', null), 'Pelipper')).toBe('já pode usar');
    expect(idealLabel(slot('nível', 31), 'Pelipper')).toBe('no Nv. 31');
    expect(idealLabel(slot('evolução', 25), 'Pelipper')).toBe('ao virar Pelipper');
    expect(idealLabel({moveId: 'x', averagePercent: 30, ideal: null}, 'Pelipper')).toBeNull();
  });
});

describe('selectedMember', () => {
  it('prefere o uuid salvo e cai no primeiro quando ele saiu', () => {
    const first = member({uuid: 'a'});
    const second = member({uuid: 'b'});
    expect(selectedMember(result([first, second]), 'b')?.uuid).toBe('b');
    expect(selectedMember(result([first, second]), 'z')?.uuid).toBe('a');
    expect(selectedMember(result([]), 'a')).toBeNull();
  });
});

describe('captureSuggestionFor', () => {
  const suggestion = {
    speciesId: 'cobblemon:starly',
    levelMin: 2,
    levelMax: 6,
    evaluatedLevel: 6,
    spawns: [],
    stages: [],
    winsToday: 2,
    winsHorizon: 3,
    total: 4,
    fillsOpponentIds: [],
    replaces: {uuid: 'a', speciesId: 'cobblemon:wingull', winsToday: 1, winsHorizon: 1},
    coveredWith: 3,
    catchable: 'liberada' as const,
    catchableReason: '',
    requirements: [],
  };
  const captures = {
    referenceLevel: 26,
    horizonLevel: 36,
    opponents: [],
    covered: 2,
    growing: [],
    ready: [suggestion],
    assumptions: [],
    limits: [],
  };

  it('só troca o selo de quem mantém quando a captura substitui esse membro', () => {
    expect(captureSuggestionFor(member({uuid: 'a'}), captures)?.speciesId).toBe('cobblemon:starly');
    expect(captureSuggestionFor(member({uuid: 'b'}), captures)).toBeNull();
    expect(
      captureSuggestionFor(
        member({uuid: 'a', next: {kind: 'evolui', speciesId: 'x', formId: 'normal', level: 20, wins: 1, total: 1}}),
        captures,
      ),
    ).toBeNull();
    expect(captureSuggestionFor(member({uuid: 'a'}), null)).toBeNull();
  });
});
