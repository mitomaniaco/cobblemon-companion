import {useCallback, useLayoutEffect, useReducer, useRef} from 'react';
import type {CompanionApi, PlayerIndividual, PlayerSnapshot, PlayerStat} from '../../platform/api';
import {describeError} from '../../platform/diagnostics';
import {
  buildRealDamageRequest,
  createDamagePlannerState,
  damagePlannerReducer,
  sameDamageIdentity,
  type DamageConfirmationKey,
  type DamagePlannerState,
  type DamageTargetDraft,
  type DamageTrainingOption,
  type DamageWorkspaceIdentity,
} from './model';

export type DamagePlannerController = {
  state: DamagePlannerState;
  selectSlot(slotIndex: number): void;
  selectCandidate(moveId: string): void;
  applyTraining(training: DamageTrainingOption): void;
  updateTarget(patch: Partial<DamageTargetDraft>): void;
  updateStat(group: 'ivs' | 'evs', stat: PlayerStat, value: string): void;
  updateConfirmation(key: DamageConfirmationKey, checked: boolean): void;
  invalidateCalculation(): void;
  calculate(): Promise<void>;
};

export function useDamagePlanner(
  api: () => CompanionApi,
  individual: PlayerIndividual | null,
  snapshot: PlayerSnapshot | null,
  revision: number | string,
): DamagePlannerController {
  const identity: DamageWorkspaceIdentity = {individualUuid: individual?.uuid ?? null, revision};
  const [storedState, dispatch] = useReducer(damagePlannerReducer, identity, createDamagePlannerState);
  const latestIdentityRef = useRef(identity);
  const requestIdRef = useRef(0);
  latestIdentityRef.current = identity;
  // biome-ignore lint/correctness/useExhaustiveDependencies: dependencies are intentional triggers for updating damage planner state when individual or revision changes
  useLayoutEffect(() => {
    dispatch({type: 'identity-changed', identity});
    requestIdRef.current += 1;
  }, [identity.individualUuid, identity.revision]);

  const state = sameDamageIdentity(storedState.identity, identity)
    ? storedState
    : damagePlannerReducer(storedState, {type: 'identity-changed', identity});

  const selectSlot = useCallback((slotIndex: number) => {
    dispatch({type: 'slot-selected', identity: latestIdentityRef.current, slotIndex});
  }, []);

  const selectCandidate = useCallback((moveId: string) => {
    dispatch({type: 'candidate-selected', identity: latestIdentityRef.current, candidateMoveId: moveId});
  }, []);

  const applyTraining = useCallback((training: DamageTrainingOption) => {
    dispatch({type: 'training-applied', identity: latestIdentityRef.current, training});
  }, []);

  const updateTarget = useCallback((patch: Partial<DamageTargetDraft>) => {
    dispatch({type: 'target-updated', identity: latestIdentityRef.current, patch});
  }, []);

  const updateStat = useCallback((group: 'ivs' | 'evs', stat: PlayerStat, value: string) => {
    dispatch({type: 'stat-updated', identity: latestIdentityRef.current, group, stat, value});
  }, []);

  const updateConfirmation = useCallback((key: DamageConfirmationKey, checked: boolean) => {
    dispatch({type: 'confirmation-updated', identity: latestIdentityRef.current, key, checked});
  }, []);

  const invalidateCalculation = useCallback(() => {
    requestIdRef.current += 1;
    dispatch({type: 'calculation-invalidated', identity: latestIdentityRef.current});
  }, []);

  const calculate = useCallback(async () => {
    const calculationIdentity = latestIdentityRef.current;
    const currentRequest = buildRealDamageRequest(individual, snapshot, state);
    if (!currentRequest || !sameDamageIdentity(state.identity, calculationIdentity)) return;

    const requestId = ++requestIdRef.current;
    dispatch({type: 'calculation-started', identity: calculationIdentity, requestId});
    try {
      const slotCount = individual?.equippedMoves.length ?? 0;
      const batch: Array<{slotIndex: number; result: Awaited<ReturnType<CompanionApi['calculateRealDamage']>>['result']}> = [];
      let currentResult: Awaited<ReturnType<CompanionApi['calculateRealDamage']>>['result'] | null = null;
      for (let slotIndex = 0; slotIndex < Math.min(4, slotCount); slotIndex += 1) {
        const request =
          slotIndex === state.currentSlotIndex
            ? currentRequest
            : buildRealDamageRequest(individual, snapshot, {...state, currentSlotIndex: slotIndex});
        if (!request) continue;
        const response = await api().calculateRealDamage(request);
        if (requestIdRef.current !== requestId || !sameDamageIdentity(latestIdentityRef.current, calculationIdentity)) return;
        batch.push({slotIndex, result: response.result});
        if (slotIndex === state.currentSlotIndex) currentResult = response.result;
      }
      if (currentResult === null) throw new Error('O golpe escolhido não pôde ser calculado.');
      dispatch({
        type: 'calculation-succeeded',
        identity: calculationIdentity,
        requestId,
        result: currentResult,
        batch,
      });
    } catch (cause) {
      if (requestIdRef.current !== requestId || !sameDamageIdentity(latestIdentityRef.current, calculationIdentity)) return;
      dispatch({
        type: 'calculation-failed',
        identity: calculationIdentity,
        requestId,
        error: describeError(cause, 'Não foi possível calcular. Atualize o save e revise os dados.'),
      });
    }
  }, [api, individual, snapshot, state]);

  return {
    state,
    selectSlot,
    selectCandidate,
    applyTraining,
    updateTarget,
    updateStat,
    updateConfirmation,
    invalidateCalculation,
    calculate,
  };
}
