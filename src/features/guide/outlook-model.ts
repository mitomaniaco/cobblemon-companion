import type {CapturePlanResult, OutlookMember, OutlookResult} from '../../platform/api';
import type {ProgressEvent} from './EventBadge';

type BoardCellState = 'selected' | 'covered' | 'gap';

export type BoardCell = {
  opponent: OutlookResult['opponents'][number];
  index: number;
  state: BoardCellState;
  /** UUIDs dos membros da party que vencem este adversário hoje. */
  winners: string[];
};

/** Membro salvo se ainda existe no resultado; senão o primeiro; `null` só com a party vazia. */
export function selectedMember(result: OutlookResult, uuid: string | null): OutlookMember | null {
  return result.members.find((member) => member.uuid === uuid) ?? result.members[0] ?? null;
}

/** Uma célula por adversário: vitória do selecionado, vitória de outro membro ou lacuna (ninguém vence). */
export function boardCells(result: OutlookResult, selectedUuid: string | null): BoardCell[] {
  const selected = selectedMember(result, selectedUuid);
  return result.opponents.map((opponent, index) => {
    const winners = result.members.filter((member) => !member.fromPc && member.wins[index]).map((member) => member.uuid);
    const state: BoardCellState = selected?.wins[index] ? 'selected' : winners.length === 0 ? 'gap' : 'covered';
    return {opponent, index, state, winners};
  });
}

/** Quantas linhas a grade de adversários ocupa com 5 colunas fixas. */
export function boardRows(total: number): number {
  return Math.max(1, Math.ceil(total / 5));
}

/** Selo do próximo passo, no vocabulário do `EventBadge`. */
export function nextBadge(member: OutlookMember, nameOf: (speciesId: string) => string): ProgressEvent {
  const next = member.next;
  switch (next.kind) {
    case 'evolui':
      return {kind: 'level', level: next.level, missing: Math.max(0, next.level - member.level)};
    case 'item':
      return {kind: 'item', itemId: next.itemId};
    case 'condição':
      return {kind: 'condition', text: next.text};
    case 'troca':
      return {kind: 'swap', name: nameOf(next.speciesId)};
    default:
      return {kind: 'keep'};
  }
}

/** Texto do selo da metade ideal: "já pode usar", "no Nv. 31" ou "ao virar Pelipper". */
export function idealLabel(slot: OutlookMember['moves'][number], evolutionName: string): string | null {
  const ideal = slot.ideal;
  if (!ideal) return null;
  if (ideal.source === 'sabe') return 'já pode usar';
  if (ideal.source === 'evolução') return `ao virar ${evolutionName}`;
  return ideal.level === null ? 'já pode usar' : `no Nv. ${ideal.level}`;
}

/** Captura que substitui este membro (só quando ele já está no teto e a captura foi calculada). */
export function captureSuggestionFor(
  member: OutlookMember,
  captures: CapturePlanResult | null,
): CapturePlanResult['growing'][number] | null {
  if (captures === null || member.next.kind !== 'mantém') return null;
  return [...captures.growing, ...captures.ready].find((suggestion) => suggestion.replaces?.uuid === member.uuid) ?? null;
}
