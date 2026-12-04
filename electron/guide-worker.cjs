'use strict';

const {buildBattlePlan} = require('./lib/guide/battle-plan.cjs');
const {buildCapturePlan} = require('./lib/guide/capture-plan.cjs');
const {buildEvolutionPlan} = require('./lib/guide/evolution-plan.cjs');
const {buildGuide} = require('./lib/guide/engine.cjs');
const {buildTeamOutlook} = require('./lib/guide/outlook.cjs');
const {withPartyPlan} = require('./lib/guide/party-order.cjs');
const {buildTrainingPlan} = require('./lib/guide/training-plan.cjs');
const {loadGuideData, loadSpawnData} = require('./lib/guide/data.cjs');
const {getPack} = require('./lib/pack-registry.cjs');

const cancelled = new Set();
let running = null;

function post(message) {
  try {
    process.parentPort.postMessage(message);
  } catch {
    /* o processo principal já está encerrando */
  }
}

// Cede o laço de eventos entre indivíduos para que a mensagem de cancelamento seja processada.
async function checkpoint(jobId) {
  await new Promise((resolve) => setImmediate(resolve));
  if (cancelled.has(jobId)) throw Object.assign(new Error('cancelado'), {code: 'CANCELLED'});
}

async function run(message) {
  const {jobId, snapshot, goal, levelCap, respectLevelCap, previousTeamUuids, request, task, packId} = message;
  running = jobId;
  try {
    const pack = typeof packId === 'string' ? getPack(packId) : null;
    const data = pack ? pack.loadGuideData() : loadGuideData();
    const input = {snapshot, data, checkpoint: () => checkpoint(jobId)};
    let result;
    if (task === 'battle-plan') result = await buildBattlePlan({...input, request});
    else if (task === 'evolution-plan') result = await buildEvolutionPlan({...input, request});
    else if (task === 'training-plan') {
      const spawns = pack ? pack.loadSpawnData() : loadSpawnData();
      result = await buildTrainingPlan({...input, data: {...data, spawns}, request});
    } else if (task === 'capture-plan') {
      const spawns = pack ? pack.loadSpawnData() : loadSpawnData();
      result = await buildCapturePlan({...input, data: {...data, spawns}, request});
    } else if (task === 'team-outlook') {
      const texts = pack ? pack.loadTexts() : null;
      result = await buildTeamOutlook({...input, texts, request});
    } else {
      const guide = await buildGuide({
        ...input,
        goal,
        levelCap: levelCap ?? null,
        respectLevelCap: respectLevelCap !== false,
        previousTeamUuids: previousTeamUuids ?? [],
      });
      result = await withPartyPlan({
        result: guide,
        snapshot,
        data: input.data,
        levelCap: levelCap ?? null,
        respectLevelCap: respectLevelCap !== false,
        checkpoint: input.checkpoint,
      });
    }
    post({type: 'result', jobId, result});
  } catch (error) {
    if (error?.code === 'CANCELLED') post({type: 'cancelled', jobId});
    else post({type: 'failed', jobId, error: String(error?.message || error)});
  } finally {
    cancelled.delete(jobId);
    running = null;
  }
}

process.parentPort.on('message', (event) => {
  const message = event.data;
  if (!message || typeof message !== 'object' || typeof message.jobId !== 'string') return;
  if (message.type === 'run') void run(message);
  else if (message.type === 'cancel' && running === message.jobId) cancelled.add(message.jobId);
});
