'use strict';

const {contextBridge, ipcRenderer} = require('electron');

let accountBehavior = {selectionDelayMs: 0, failSelection: false, failNextList: false};
const bridge = {
  calculate: (request) => ipcRenderer.invoke('companion:calculate', request),
  calculateRealDamage: (request) => ipcRenderer.invoke('companion:calculate-real-damage', request),
  cancel: (jobId) => ipcRenderer.invoke('companion:cancel', {jobId}),
  readPackContext: (...args) => {
    if (args.length !== 0) return Promise.reject(new TypeError('A leitura do perfil ativo não aceita argumentos'));
    return ipcRenderer.invoke('companion:read-pack-context');
  },
  listSaveProfiles: (...args) => {
    if (args.length !== 0) return Promise.reject(new TypeError('A lista de perfis não aceita argumentos'));
    return ipcRenderer.invoke('companion:list-save-profiles');
  },
  selectSaveProfile: (id) => ipcRenderer.invoke('companion:select-save-profile', id),
  readPlayerSnapshot: (...args) => {
    if (args.length !== 0) return Promise.reject(new TypeError('A leitura do snapshot não aceita argumentos'));
    return ipcRenderer.invoke('companion:read-player-snapshot');
  },
  listSaveAccounts: (...args) => {
    if (args.length !== 0) return Promise.reject(new TypeError('A lista de contas não aceita argumentos'));
    if (accountBehavior.failNextList) {
      accountBehavior = {...accountBehavior, failNextList: false};
      return Promise.reject(new Error('Falha sintética ao atualizar a lista'));
    }
    return ipcRenderer.invoke('companion:list-save-accounts');
  },
  selectSaveAccount: (id) => {
    const select = () => {
      if (accountBehavior.failSelection) return Promise.reject(new Error('Falha sintética ao selecionar conta'));
      return ipcRenderer.invoke('companion:select-save-account', id);
    };
    if (accountBehavior.selectionDelayMs === 0) return select();
    return new Promise((resolve) => setTimeout(resolve, accountBehavior.selectionDelayMs)).then(select);
  },
  onSnapshotChanged: (callback) => {
    if (typeof callback !== 'function') throw new TypeError('onSnapshotChanged precisa de uma função');
    const listener = (_event, snapshot) => callback(snapshot);
    ipcRenderer.on('companion:snapshot-changed', listener);
    return () => ipcRenderer.removeListener('companion:snapshot-changed', listener);
  },
  setAutoRefresh: (enabled) => ipcRenderer.invoke('companion:auto-refresh', enabled),
  setDataSource: (source) => ipcRenderer.invoke('companion:set-data-source', source),
  buildGuide: (request) => ipcRenderer.invoke('companion:guide-build', request),
  listGuideTrainers: () => ipcRenderer.invoke('companion:guide-trainers'),
  guideNextGoal: () => ipcRenderer.invoke('companion:guide-next-goal'),
  guideTrainerDetail: (trainerId) => ipcRenderer.invoke('companion:guide-trainer-detail', trainerId),
  readPlayerAvatar: () => ipcRenderer.invoke('companion:player-avatar'),
  readGuideProgress: () => ipcRenderer.invoke('companion:read-progress'),
  onProgressChanged: (callback) => {
    if (typeof callback !== 'function') throw new TypeError('onProgressChanged precisa de uma função');
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('companion:progress-changed', listener);
    return () => ipcRenderer.removeListener('companion:progress-changed', listener);
  },
  buildBattlePlan: (request) => ipcRenderer.invoke('companion:battle-plan-build', request),
  buildEvolutionPlan: (request) => ipcRenderer.invoke('companion:evolution-plan-build', request),
  buildCapturePlan: (request) => ipcRenderer.invoke('companion:capture-plan-build', request),
  buildTrainingPlan: (request) => ipcRenderer.invoke('companion:training-plan-build', request),
  buildTeamOutlook: (request) => ipcRenderer.invoke('companion:team-outlook-build', request),
};

if (window.location.search === '?runtime-test') {
  bridge.test = Object.freeze({
    simulateSnapshotChange: () => ipcRenderer.invoke('companion:test:simulate-snapshot-change'),
    simulateProgressChange: () => ipcRenderer.invoke('companion:test:simulate-progress-change'),
    setBehavior: (behavior) => ipcRenderer.invoke('companion:test:behavior', behavior),
    getResponses: () => ipcRenderer.invoke('companion:test:responses'),
    getArtworkManifest: () => ipcRenderer.invoke('companion:test:artwork-manifest'),
    setAccountBehavior: (behavior) => {
      accountBehavior = {...accountBehavior, ...behavior};
    },
  });
}

contextBridge.exposeInMainWorld('cobblemonCompanion', Object.freeze(bridge));
