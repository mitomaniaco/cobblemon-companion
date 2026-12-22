'use strict';

process.env.COMPANION_RUNTIME_TEST_MODE = '1';

const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {app, BrowserWindow} = require('electron');

if (process.env.COMPANION_REQUIRE_MEDIUM === '1') {
  try {
    const user = execFileSync('whoami.exe', {encoding: 'utf8', timeout: 5000}).trim();
    const groups = execFileSync('whoami.exe', ['/groups'], {encoding: 'utf8', timeout: 5000});
    const integritySid = groups.match(/\bS-1-16-\d+\b/)?.[0] || null;
    console.log(`RUNTIME_TOKEN ${JSON.stringify({pid: process.pid, user, integritySid})}`);
    if (integritySid !== 'S-1-16-8192') {
      console.error('Electron não iniciou o teste: token do próprio runtime não é Medium.');
      process.exit(2);
    }
  } catch (error) {
    console.error(`Electron não iniciou o teste: falha ao verificar token (${error.message}).`);
    process.exit(2);
  }
}

const runtimeProfile = process.env.COMPANION_RUNTIME_PROFILE
  ? path.resolve(process.env.COMPANION_RUNTIME_PROFILE)
  : path.resolve(__dirname, '../.runtime/runtime-test-user-data');
fs.mkdirSync(runtimeProfile, {recursive: true});
app.setPath('userData', runtimeProfile);
app.setPath('sessionData', runtimeProfile);
app.commandLine.appendSwitch('enable-logging', 'file');
app.commandLine.appendSwitch('log-file', path.join(runtimeProfile, 'electron.log'));
console.log(`RUNTIME_PROFILE ${JSON.stringify({userData: app.getPath('userData'), sessionData: app.getPath('sessionData')})}`);

require('../electron/main.cjs');

const timeoutMs = 8000;
let finished = false;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForWindow() {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const window = BrowserWindow.getAllWindows()[0];
    if (window && !window.isDestroyed() && !window.webContents.isLoadingMainFrame()) return window;
    await delay(25);
  }
  throw new Error('A janela Electron não carregou a primeira tela.');
}

async function waitFor(webContents, expression, description) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await webContents.executeJavaScript(expression)) return;
    await delay(25);
  }
  throw new Error(`Tempo esgotado aguardando: ${description}`);
}

async function evaluate(webContents, expression) {
  return webContents.executeJavaScript(expression);
}

/**
 * A "Comparação fixa" saiu do menu; o runtime dela continua coberto pela ponte:
 * resultado 36/50, cancelamento, resposta antiga e falha do worker.
 */
async function run() {
  const window = await waitForWindow();
  const {webContents} = window;
  await waitFor(
    webContents,
    'Boolean(window.cobblemonCompanion?.test && window.cobblemonCompanion?.calculate && window.cobblemonCompanion?.cancel)',
    'ponte de cálculo offline e teste',
  );
  assert.equal(
    await evaluate(
      webContents,
      `Boolean([...document.querySelectorAll('nav[aria-label="Vistas"] button')].find(button => button.textContent.trim() === 'Comparação fixa'))`,
    ),
    false,
    'A rota "Comparação fixa" continuou no menu.',
  );

  const form = {targetSpecies: 'cobblemon:floatzel', targetLevel: 20, candidateMove: 'cobblemon:thunderbolt'};
  const request = (jobId, revision) => JSON.stringify({jobId, revision, form});

  await evaluate(webContents, "window.cobblemonCompanion.test.setBehavior('normal')");
  const current = await evaluate(webContents, `window.cobblemonCompanion.calculate(${request('runtime-current', 0)})`);
  assert.equal(current?.status, 'current');
  assert.equal(current?.result?.current?.min, 36);
  assert.equal(current?.result?.candidate?.min, 50);
  console.log('PASS comparação fixa pela ponte: resultado 36/50');

  await evaluate(webContents, "window.cobblemonCompanion.test.setBehavior('delay')");
  const cancelled = await evaluate(
    webContents,
    `(async () => {
    const jobId = 'runtime-cancel';
    const pending = window.cobblemonCompanion.calculate(${request('runtime-cancel', 1)});
    await new Promise((resolve) => setTimeout(resolve, 80));
    await window.cobblemonCompanion.cancel(jobId);
    return pending;
  })()`,
  );
  assert.equal(cancelled?.status, 'cancelled');
  assert.equal(cancelled?.result, undefined);
  console.log('PASS cancelamento IPC sem publicar resultado');

  await evaluate(webContents, "window.cobblemonCompanion.test.setBehavior('delay')");
  const pair = await evaluate(
    webContents,
    `(async () => {
    const first = window.cobblemonCompanion.calculate(${request('runtime-stale-1', 2)});
    await new Promise((resolve) => setTimeout(resolve, 100));
    const second = window.cobblemonCompanion.calculate(${request('runtime-stale-2', 3)});
    return Promise.all([first, second]);
  })()`,
  );
  assert.equal(pair[0]?.status, 'stale');
  assert.equal(pair[1]?.status, 'current');
  assert.ok(pair[1]?.result);
  console.log('PASS resposta antiga marcada stale e a atual preservada');

  await evaluate(webContents, "window.cobblemonCompanion.test.setBehavior('failure')");
  const failed = await evaluate(webContents, `window.cobblemonCompanion.calculate(${request('runtime-failure', 4)})`);
  assert.equal(failed?.status, 'failed');
  assert.match(failed?.error || '', /Falha de fixture solicitada pelo harness/);
  assert.equal(failed?.result, undefined);
  await evaluate(webContents, "window.cobblemonCompanion.test.setBehavior('normal')");
  console.log('PASS falha do worker sem resultado antigo');

  const statuses = await evaluate(webContents, 'window.cobblemonCompanion.test.getResponses()');
  console.log(`RESPONSES ${JSON.stringify(statuses)}`);
}

async function finish(error) {
  if (error) {
    console.error(error.stack || error);
    app.exit(1);
    return;
  }
  if (finished) return;
  finished = true;
  const window = BrowserWindow.getAllWindows()[0];
  if (window && !window.isDestroyed()) window.close();
  if (process.exitCode) app.exit(process.exitCode);
  else app.quit();
}

const safetyTimer = setTimeout(() => {
  void finish(new Error('Harness excedeu o limite total de execução.'));
}, 30000);

app
  .whenReady()
  .then(() => run())
  .then(
    () => finish(),
    (error) => finish(error),
  )
  .finally(() => clearTimeout(safetyTimer));

process.on('uncaughtException', (error) => {
  void finish(error);
});
process.on('unhandledRejection', (error) => {
  void finish(error);
});
