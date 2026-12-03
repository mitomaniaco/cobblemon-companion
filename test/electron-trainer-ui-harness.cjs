'use strict';

process.env.COMPANION_RUNTIME_TEST_MODE = '1';
process.env.COMPANION_TRAINER_UI_TEST_MODE = '1';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {app, BrowserWindow, ipcMain} = require('electron');

const diagnosticsRoot = path.resolve(__dirname, '../.runtime/diagnostics');
fs.mkdirSync(diagnosticsRoot, {recursive: true});
const runDirectory = fs.mkdtempSync(path.join(diagnosticsRoot, 'trainer-ui-'));
const profileDirectory = path.join(runDirectory, 'electron-profile');
fs.mkdirSync(profileDirectory, {recursive: true});
app.setPath('userData', profileDirectory);
app.setPath('sessionData', profileDirectory);
app.commandLine.appendSwitch('enable-logging', 'file');
app.commandLine.appendSwitch('log-file', path.join(runDirectory, 'electron.log'));

// Handlers IPC reais do main, capturados antes de ele registrá-los: o harness precisa trocar um deles por uma falha única.
const ipcHandlers = new Map();
const realIpcHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, handler) => {
  ipcHandlers.set(channel, handler);
  return realIpcHandle(channel, handler);
};

// Espião de fs no processo principal (o harness e o main compartilham o processo). Só registra enquanto `active`.
// Limite: módulos que desestruturaram `fs` antes da instalação ou código nativo do Electron não passam por aqui.
const repoRoot = path.resolve(__dirname, '..');
// Lido antes do espião ligar: a conferência da demonstração só usa o booleano.
const typeIconsAvailable = fs.existsSync(path.join(repoRoot, 'public', 'types'));
const fsSpy = {active: false, touched: [], violations: []};
const normalizeSpyPath = (value) => path.resolve(String(value)).replaceAll('\\', '/').toLowerCase();
const spyAllowedRoots = [
  path.join(repoRoot, 'data'),
  path.join(repoRoot, 'dist', 'renderer'),
  path.join(repoRoot, 'node_modules'),
  path.join(repoRoot, 'electron'),
  path.join(repoRoot, 'package.json'),
  profileDirectory,
  runDirectory,
  path.dirname(process.execPath),
  process.resourcesPath,
  os.tmpdir(),
  process.env.SystemRoot,
]
  .filter(Boolean)
  .map(normalizeSpyPath);
const spyForbidden = /(^|\/)(config\.json|server\.properties|usercache(\.json)?|playerdata|pokemon)(\/|$)|\.dat(_old)?$/;
const rendererRoot = normalizeSpyPath(path.join(repoRoot, 'dist', 'renderer'));
function recordFsAccess(operation, target) {
  if (!fsSpy.active) return;
  let value = target;
  if (value instanceof URL) value = require('node:url').fileURLToPath(value);
  if (Buffer.isBuffer(value)) value = value.toString();
  if (typeof value !== 'string') return;
  const normalized = normalizeSpyPath(value);
  fsSpy.touched.push(`${operation} ${normalized}`);
  const inside = spyAllowedRoots.some((root) => normalized === root || normalized.startsWith(`${root}/`));
  // As artes do app vivem em dist/renderer/pokemon: o nome da pasta não pode ser confundido com o pokemon/ do save.
  const rendererAsset = normalized === rendererRoot || normalized.startsWith(`${rendererRoot}/`);
  if (!inside || (spyForbidden.test(normalized) && !rendererAsset)) {
    fsSpy.violations.push(`${operation} ${value}`);
  }
}
for (const name of [
  'readFileSync',
  'openSync',
  'statSync',
  'lstatSync',
  'readdirSync',
  'realpathSync',
  'existsSync',
  'accessSync',
  'opendirSync',
  'readFile',
  'open',
  'stat',
  'lstat',
  'readdir',
  'realpath',
  'access',
  'opendir',
  'watch',
  'watchFile',
  'createReadStream',
]) {
  const original = fs[name];
  const wrapped = (target, ...rest) => {
    recordFsAccess(name, target);
    return original(target, ...rest);
  };
  if (name === 'realpathSync') wrapped.native = original.native;
  fs[name] = wrapped;
}
for (const name of ['readFile', 'open', 'stat', 'lstat', 'readdir', 'realpath', 'access', 'opendir']) {
  const original = fs.promises[name];
  fs.promises[name] = (target, ...rest) => {
    recordFsAccess(`promises.${name}`, target);
    return original(target, ...rest);
  };
}

const screenshotPaths = Object.freeze({
  preview: path.join(runDirectory, 'move-preview.png'),
  gardevoirDamage: path.join(runDirectory, 'gardevoir-damage-result.png'),
  guide1440: path.join(runDirectory, 'guide-1440.png'),
  guideCapExcluded: path.join(runDirectory, 'guide-cap-excluded.png'),
  guideCapIgnored: path.join(runDirectory, 'guide-cap-ignored.png'),
  guide1200: path.join(runDirectory, 'guide-1200.png'),
  guide800: path.join(runDirectory, 'guide-800.png'),
  guideNotices: path.join(runDirectory, 'guide-notices.png'),
  trainerCard: path.join(runDirectory, 'guide-trainer-card.png'),
  tooltip: path.join(runDirectory, 'guide-tooltip.png'),
  trainerCard1200: path.join(runDirectory, 'guide-trainer-card-1200.png'),
  trainerCard800: path.join(runDirectory, 'guide-trainer-card-800.png'),
  battlePlan: path.join(runDirectory, 'battle-plan.png'),
  battlePlan1200: path.join(runDirectory, 'battle-plan-1200.png'),
  battlePlan800: path.join(runDirectory, 'battle-plan-800.png'),
  captures: path.join(runDirectory, 'captures.png'),
  training: path.join(runDirectory, 'training.png'),
  evolutions: path.join(runDirectory, 'evolutions.png'),
  evolutions1280: path.join(runDirectory, 'evolutions-1280x680.png'),
  evolutions1568x742: path.join(runDirectory, 'evolutions-1568x742.png'),
  evolutions1568x880: path.join(runDirectory, 'evolutions-1568x880.png'),
  evolutions1200: path.join(runDirectory, 'evolutions-1200.png'),
  evolutions800: path.join(runDirectory, 'evolutions-800.png'),
  captures1280: path.join(runDirectory, 'captures-1280x680.png'),
  captures1568x742: path.join(runDirectory, 'captures-1568x742.png'),
  captures1568x880: path.join(runDirectory, 'captures-1568x880.png'),
  captures1200: path.join(runDirectory, 'captures-1200.png'),
  captures800: path.join(runDirectory, 'captures-800.png'),
  damageCompact: path.join(runDirectory, 'damage-800.png'),
  damageDefaultViewport: path.join(runDirectory, 'damage-default-viewport.png'),
  damage1280: path.join(runDirectory, 'damage-1280.png'),
  damage1568: path.join(runDirectory, 'damage-1568.png'),
  team1440: path.join(runDirectory, 'team-1440.png'),
  team1200: path.join(runDirectory, 'team-1200.png'),
  team800: path.join(runDirectory, 'team-800.png'),
  team200Percent: path.join(runDirectory, 'team-200-percent.png'),
  collection800: path.join(runDirectory, 'collection-800.png'),
  collection200Percent: path.join(runDirectory, 'collection-200-percent.png'),
  errorScreen: path.join(runDirectory, 'error-screen.png'),
  demoGuide: path.join(runDirectory, 'demo-guide.png'),
  demoTeam1280: path.join(runDirectory, 'equipe-demo-1280x680.png'),
  demoTeam1568: path.join(runDirectory, 'equipe-demo-1568x742.png'),
  demoPc1280: path.join(runDirectory, 'pc-demo-1280x680.png'),
  demoPc1568: path.join(runDirectory, 'pc-demo-1568x742.png'),
  demoFicha1280: path.join(runDirectory, 'ficha-demo-1280x680.png'),
  demoFicha1568: path.join(runDirectory, 'ficha-demo-1568x742.png'),
  eeveeBranches: path.join(runDirectory, 'ficha-eevee-branches.png'),
  golpesDemo1280: path.join(runDirectory, 'golpes-demo-1280x680.png'),
  golpesDemo1568: path.join(runDirectory, 'golpes-demo-1568x742.png'),
  demoDamage1280: path.join(runDirectory, 'demo-damage-1280x680.png'),
  demoDamage1568: path.join(runDirectory, 'demo-damage-1568x742.png'),
  demoError: path.join(runDirectory, 'demo-error-shortcut.png'),
});
require('../electron/main.cjs');

const timeoutMs = 60_000;
let finished = false;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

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
  throw new Error('A janela segura do aplicativo não carregou.');
}

async function evaluate(contents, expression) {
  return contents.executeJavaScript(expression);
}

async function waitFor(contents, expression, description) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(contents, expression)) return;
    await delay(25);
  }
  throw new Error(`Tempo esgotado: ${description}.`);
}

async function clickButton(contents, label) {
  await evaluate(
    contents,
    `(() => {
    const button = [...document.querySelectorAll('button')]
      .find(item => item.textContent.trim() === ${JSON.stringify(label)});
    if (!button) throw new Error('Botão acessível não encontrado.');
    button.click();
  })()`,
  );
}

/** Abre "Ajustar à mão" no Dano uma única vez; os campos de IV/EV/habilidade só existem com o painel aberto. */
async function openDamageManual(contents) {
  const expanded = await evaluate(
    contents,
    `Boolean([...document.querySelectorAll('.real-damage-planner button')]
      .find(button => button.textContent.trim() === 'Ajustar à mão' && button.getAttribute('aria-expanded') === 'true'))`,
  );
  if (expanded) return;
  await clickButton(contents, 'Ajustar à mão');
  await waitFor(
    contents,
    `document.querySelector('.real-damage-planner')?.innerText.includes('Potencial · 0–31')`,
    'ajustes manuais do alvo',
  );
}

/** Em janela larga a página do Guia é só o Trainer Card: nada de rolagem vertical. */
async function assertGuideNoScroll(contents, where) {
  const metrics = await evaluate(
    contents,
    `(() => {const node = document.querySelector('[aria-label="Guia"]'); return {scrollHeight: node.scrollHeight, clientHeight: node.clientHeight, width: window.innerWidth};})()`,
  );
  check(metrics.width >= 1100, 'A checagem de rolagem do Guia exige a janela larga.');
  check(
    metrics.scrollHeight <= metrics.clientHeight + 1,
    `O Guia ${where} tem rolagem vertical (${metrics.scrollHeight} > ${metrics.clientHeight}).`,
  );
}

/** Os avisos do guia vivem num diálogo aberto pelo botão "Avisos" do Trainer Card. */
async function openGuideNotices(contents) {
  const dialogOpen = `Boolean([...document.querySelectorAll('[role="dialog"]')].some(node => node.innerText.includes('Avisos do guia')))`;
  if (await evaluate(contents, dialogOpen)) return;
  const found = await evaluate(
    contents,
    `(() => {
    const button = document.querySelector('[aria-label="Trainer Card"] button[aria-label^="Avisos"]');
    if (!button) return false;
    button.click();
    return true;
  })()`,
  );
  check(found, 'O botão "Avisos" não existe na barra do Trainer Card.');
  await waitFor(contents, dialogOpen, 'diálogo "Avisos do guia" aberto');
}

async function closeGuideNotices(contents) {
  const dialogOpen = `Boolean([...document.querySelectorAll('[role="dialog"]')].some(node => node.innerText.includes('Avisos do guia')))`;
  if (!(await evaluate(contents, dialogOpen))) return;
  await evaluate(
    contents,
    `[...document.querySelectorAll('[role="dialog"]')].find(node => node.innerText.includes('Avisos do guia'))?.querySelector('button[aria-label="Fechar"]')?.click()`,
  );
  await waitFor(contents, `!(${dialogOpen})`, 'diálogo "Avisos do guia" fechado');
}

async function waitForGuideNotices(contents, expression, description) {
  await openGuideNotices(contents);
  await waitFor(contents, expression, description);
  await closeGuideNotices(contents);
}

async function selectGuideTab(contents, label) {
  const found = await evaluate(
    contents,
    `(() => {
    const tab = [...document.querySelectorAll('[aria-label="Ferramentas do guia"] [role="tab"]')]
      .find(item => item.getAttribute('aria-label') === ${JSON.stringify(label)});
    if (!tab) return false;
    tab.click();
    return true;
  })()`,
  );
  check(found, `A aba "${label}" não existe em "Ferramentas do guia".`);
  await waitFor(
    contents,
    `[...document.querySelectorAll('[aria-label="Ferramentas do guia"] [role="tab"]')].some(item => item.getAttribute('aria-label') === ${JSON.stringify(label)} && item.getAttribute('aria-selected') === 'true')`,
    `aba do guia "${label}" selecionada`,
  );
}

async function navigate(contents, label) {
  await evaluate(
    contents,
    `(() => {
    const button = [...document.querySelectorAll('nav[aria-label="Vistas"] button')]
      .find(item => item.textContent.trim() === ${JSON.stringify(label)});
    if (!button) throw new Error('Rota acessível não encontrada.');
    button.click();
  })()`,
  );
}

async function selectIndividual(contents, uuid) {
  await evaluate(
    contents,
    `(() => {
    const item = [...document.querySelectorAll('[data-individual-id]')]
      .find(node => node.dataset.individualId === ${JSON.stringify(uuid)});
    if (!item) throw new Error('Indivíduo sintético não encontrado na coleção atual.');
    item.click();
  })()`,
  );
  await waitFor(
    contents,
    `(() => {
    const selected = [...document.querySelectorAll('[data-individual-id]')]
      .find(node => node.dataset.individualId === ${JSON.stringify(uuid)});
    return selected?.getAttribute('aria-selected') === 'true'
      && Boolean(document.querySelector('[data-testid="individual-details"]'));
  })()`,
    'seleção do UUID na coleção',
  );
}

async function clickTab(contents, label) {
  if (label !== 'Golpes') return;
  // A folha única não tem abas: "Golpes" agora abre a prévia de troca no diálogo "Trocar golpe".
  await evaluate(
    contents,
    `(() => {
    const button = [...document.querySelectorAll('[data-testid="individual-details"] button')]
      .find((node) => node.textContent.trim() === 'Trocar golpe');
    button?.click();
  })()`,
  );
  await waitFor(
    contents,
    `Boolean(document.querySelector('[role="dialog"] [aria-label="Prévia da troca planejada"], [role="dialog"]'))`,
    'diálogo Trocar golpe',
  );
}

async function openCaptureDetails(contents) {
  await waitFor(
    contents,
    `Boolean(document.querySelector('[data-testid="individual-details"] h2')) && document.querySelector('[data-testid="individual-details"]').innerText.length > 20`,
    'ficha do indivíduo selecionado',
  );
}

async function selectedUuid(contents) {
  return evaluate(
    contents,
    `(() => {
    const item = [...document.querySelectorAll('[data-individual-id]')]
      .find(node => node.getAttribute('aria-selected') === 'true');
    return item?.dataset.individualId ?? null;
  })()`,
  );
}

async function chooseSelect(contents, labelText, optionText) {
  const listboxName = `${labelText} opções`;
  await evaluate(
    contents,
    `(() => {
    const trigger = [...document.querySelectorAll('button[aria-haspopup]')].find(button =>
      (button.getAttribute('aria-labelledby') || '').split(/\\s+/)
        .some(id => document.getElementById(id)?.textContent.trim() === ${JSON.stringify(labelText)}));
    if (!trigger) throw new Error('O acionador acessível do seletor não foi encontrado.');
    trigger.click();
  })()`,
  );
  await waitFor(
    contents,
    `(() => [...document.querySelectorAll('[role="listbox"]')]
    .some(listbox => listbox.getAttribute('aria-label') === ${JSON.stringify(listboxName)}
      && listbox.getClientRects().length > 0))()`,
    `opções de ${labelText}`,
  );
  await evaluate(
    contents,
    `(() => {
    const listbox = [...document.querySelectorAll('[role="listbox"]')]
      .find(item => item.getAttribute('aria-label') === ${JSON.stringify(listboxName)});
    const option = [...(listbox?.querySelectorAll('[role="option"]') || [])]
      .find(item => item.textContent.trim() === ${JSON.stringify(optionText)}
        && item.getClientRects().length > 0);
    if (!option) throw new Error('A opção acessível não foi encontrada.');
    option.click();
  })()`,
  );
}

async function chooseComboBox(contents, labelText, optionText) {
  const listboxName = `${labelText} opções`;
  const listboxVisible = `(() => [...document.querySelectorAll('[role="listbox"]')]
    .some(listbox => listbox.getAttribute('aria-label') === ${JSON.stringify(listboxName)}
      && listbox.getClientRects().length > 0))()`;
  let opened = false;
  // A abertura da lista depende de foco real na janela; tenta de novo em vez de depender de uma única corrida.
  for (let attempt = 0; attempt < 4 && !opened; attempt += 1) {
    await evaluate(
      contents,
      `(() => {
      const label = [...document.querySelectorAll('.real-damage-planner label')]
        .find(node => node.textContent.trim() === ${JSON.stringify(labelText)});
      const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
      if (!(input instanceof HTMLInputElement)) throw new Error('O campo de busca acessível não foi encontrado.');
      input.focus();
      input.select();
    })()`,
    );
    contents.focus();
    await contents.insertText(optionText);
    try {
      await waitFor(contents, listboxVisible, `opções de ${labelText}`);
      opened = true;
    } catch {
      opened = false;
    }
  }
  check(opened, `As opções de ${labelText} não abriram depois de digitar.`);
  await evaluate(
    contents,
    `(() => {
    const listbox = [...document.querySelectorAll('[role="listbox"]')]
      .find(item => item.getAttribute('aria-label') === ${JSON.stringify(listboxName)});
    const option = [...(listbox?.querySelectorAll('[role="option"]') || [])]
      .find(item => item.textContent.trim() === ${JSON.stringify(optionText)});
    if (!option) throw new Error('A opção acessível não foi encontrada.');
    option.click();
  })()`,
  );
  await waitFor(
    contents,
    `(() => {
    const label = [...document.querySelectorAll('.real-damage-planner label')]
      .find(node => node.textContent.trim() === ${JSON.stringify(labelText)});
    return document.getElementById(label?.htmlFor || '')?.value === ${JSON.stringify(optionText)};
  })()`,
    `valor de ${labelText}`,
  );
}

async function pickOption(contents, listboxLabel, optionLabel) {
  const findOption = `(() => {
    const listbox = [...document.querySelectorAll('[role="listbox"]')]
      .find(item => item.getAttribute('aria-label') === ${JSON.stringify(listboxLabel)});
    return [...(listbox?.querySelectorAll('[role="option"]') || [])]
      .find(item => item.getAttribute('aria-label') === ${JSON.stringify(optionLabel)});
  })()`;
  const point = await evaluate(
    contents,
    `(() => {
    const option = ${findOption};
    if (!option) throw new Error('A opção do seletor de golpes não foi encontrada.');
    option.scrollIntoView({ block: 'center', inline: 'center' });
    const rect = option.getBoundingClientRect();
    return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
  })()`,
  );
  contents.sendInputEvent({type: 'mouseMove', x: point.x, y: point.y});
  contents.sendInputEvent({type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1});
  contents.sendInputEvent({type: 'mouseUp', x: point.x, y: point.y, button: 'left', clickCount: 1});
  await waitFor(contents, `${findOption}?.getAttribute('aria-selected') === 'true'`, `seleção de ${optionLabel}`);
}

async function setLabeledInput(contents, labelText, value, groupLegend = null) {
  await evaluate(
    contents,
    `(() => {
    const labels = [...document.querySelectorAll('.real-damage-planner label')]
      .filter(node => node.textContent.trim() === ${JSON.stringify(labelText)});
    const label = labels.find(node => !${JSON.stringify(groupLegend)}
      || node.closest('fieldset')?.querySelector('legend')?.textContent.trim() === ${JSON.stringify(groupLegend)});
    const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
    if (!(input instanceof HTMLInputElement)) throw new Error('Campo de entrada acessível não encontrado.');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(String(value))});
    input.dispatchEvent(new Event('input', {bubbles: true}));
    input.dispatchEvent(new Event('change', {bubbles: true}));
  })()`,
  );
}

async function capture(window, filePath, anchorSelector) {
  const resolved = path.resolve(filePath);
  check(resolved.startsWith(`${diagnosticsRoot}${path.sep}`), 'A captura solicitada está fora de .runtime/diagnostics.');
  await evaluate(
    window.webContents,
    `(() => {
    const target = document.querySelector(${JSON.stringify(anchorSelector)});
    if (!target) throw new Error('A superfície sintética da captura não foi encontrada.');
    let container = target.parentElement;
    while (container && container !== document.body) {
      const overflowY = getComputedStyle(container).overflowY;
      if ((overflowY === 'auto' || overflowY === 'scroll')
        && container.scrollHeight > container.clientHeight) break;
      container = container.parentElement;
    }
    if (!container || container === document.body) {
      target.scrollIntoView({block: 'center', behavior: 'instant'});
      return;
    }
    const targetRect = target.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    container.scrollTop += targetRect.top - containerRect.top - 16;
  })()`,
  );
  const pageScroll = await evaluate(
    window.webContents,
    '({documentTop: document.documentElement.scrollTop, bodyTop: document.body.scrollTop})',
  );
  check(pageScroll.documentTop === 0 && pageScroll.bodyTop === 0, 'A captura deslocou a navegação global para fora do viewport.');
  // Fotografar durante a montagem pega "Calculando…" e artes vazias: espera o estado assentar.
  await evaluate(
    window.webContents,
    `(() => {
      for (const img of document.images) {
        if (img.complete && img.naturalWidth > 0) continue;
        const src = img.getAttribute('src');
        if (!src) continue;
        img.loading = 'eager';
        img.removeAttribute('src');
        void img.offsetWidth;
        img.setAttribute('src', src);
      }
    })()`,
  );
  try {
    await waitFor(
      window.webContents,
      `(() => {
        const visible = (node) => node instanceof HTMLElement && node.offsetParent !== null;
        const images = [...document.images].filter((img) => {
          const rect = img.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0
            && rect.bottom > -200 && rect.top < window.innerHeight + 200
            && rect.right > -200 && rect.left < window.innerWidth + 200;
        });
        return ![...document.querySelectorAll('[aria-busy="true"]')].some(visible)
          && !/Calculando/.test(document.body.innerText)
          && images.every((img) => img.complete && img.naturalWidth > 0);
      })()`,
      'captura com carregamento e imagens assentados',
    );
  } catch (error) {
    const pending = await evaluate(
      window.webContents,
      `(() => ({
        busy: [...document.querySelectorAll('[aria-busy="true"]')]
          .filter((node) => node instanceof HTMLElement && node.offsetParent !== null)
          .map((node) => node.getAttribute('aria-label') || node.className),
        calculating: /Calculando[^\\n]*/.exec(document.body.innerText)?.[0] ?? null,
        brokenImages: [...document.images]
          .filter((img) => {
            const rect = img.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && (!img.complete || img.naturalWidth === 0);
          })
          .map((img) => img.getAttribute('src')),
      }))()`,
    );
    throw new Error(`${error.message} Pendências: ${JSON.stringify(pending)}`);
  }
  await delay(50);
  // Logo após trocar zoom ou tamanho, o compositor pode recusar a cópia (UnknownVizError); tenta de novo por até 2 s.
  let image = null;
  for (let attempt = 1; image === null; attempt += 1) {
    try {
      image = await window.capturePage();
    } catch (error) {
      if (attempt === 10) throw error;
      await delay(200);
    }
  }
  fs.writeFileSync(resolved, image.toPNG());
  check(image.getSize().width > 0 && image.getSize().height > 0, 'A captura de tela ficou vazia.');
}

function idSet(items) {
  return new Set(items.map((item) => item.uuid));
}

async function detailArtworkState(contents) {
  return evaluate(
    contents,
    `(() => {
    const figure = document.querySelector('[data-testid="individual-details"] figure[data-artwork]');
    return {
      source: figure?.dataset.artwork || null,
      shiny: figure?.dataset.shiny || null,
      marked: [...(figure?.querySelectorAll('[role="img"]') || [])].map(node => node.getAttribute('aria-label')),
      caption: figure?.querySelector('figcaption')?.textContent.trim() || null,
    };
  })()`,
  );
}

async function exerciseCollectionAndDamage(window, snapshot) {
  const contents = window.webContents;
  const team = snapshot.individuals.filter((individual) => individual.location.container === 'party');
  const pc = snapshot.individuals.filter((individual) => individual.location.container === 'pc');
  const uniqueUuids = new Set(snapshot.individuals.map((individual) => individual.uuid));
  check(uniqueUuids.size === snapshot.individuals.length, 'Os indivíduos sintéticos não têm UUIDs únicos.');
  const repeatedSpecies = new Map();
  for (const individual of snapshot.individuals) {
    repeatedSpecies.set(individual.speciesId, [...(repeatedSpecies.get(individual.speciesId) || []), individual.uuid]);
  }
  check(
    [...repeatedSpecies.values()].some((uuids) => uuids.length > 1),
    'A fixture não contém indivíduos repetidos da mesma espécie.',
  );
  check(team.length > 0 && pc.length > 0, 'A fixture precisa conter indivíduos na equipe e no PC.');

  await waitFor(contents, 'Boolean(document.querySelector(\'[data-testid="refresh-snapshot"]\'))', 'ação de atualização');
  // Leitura inicial automática (#137): o snapshot aparece sem clicar em "Atualizar do save"; o convite nunca chega a ser necessário.
  await waitForGuideNotices(
    contents,
    `(() => {
    const active = [...document.querySelectorAll('nav[aria-label="Vistas"] button')].find(button => button.getAttribute('aria-current') === 'page');
    return active?.textContent.trim() === 'Guia' && document.body.innerText.includes('Captura de') && !document.body.innerText.includes('Atualize do save para montar o time');
  })()`,
    'captura carregada sozinha ao abrir, sem clique',
  );
  check(
    await evaluate(contents, "document.querySelector('[data-testid=\"refresh-snapshot\"]')?.textContent.trim() === 'Atualizar do save'"),
    'Depois da leitura inicial o botão manual deve continuar disponível como releitura.',
  );
  await navigate(contents, 'Equipe');
  await waitFor(
    contents,
    `(() => {
    const items = [...document.querySelectorAll('[data-testid="collection"] [data-individual-id]')]
      .map(node => node.dataset.individualId);
    return items.length === ${team.length};
  })()`,
    'carregamento sintético da equipe',
  );
  const teamIds = await evaluate(
    contents,
    "[...document.querySelectorAll('[data-testid=collection] [data-individual-id]')].map(node => node.dataset.individualId)",
  );
  assert.deepEqual(new Set(teamIds), idSet(team), 'A rota Equipe não corresponde aos UUIDs capturados.');

  const alternate = snapshot.individuals.find((individual) => individual.formId !== 'normal');
  const damageIndividual = snapshot.individuals.find(
    (individual) =>
      individual.equippedMovesKnown &&
      individual.learnedMovesKnown &&
      individual.equippedMoves.length > 0 &&
      individual.learnedMoves.length > 0,
  );
  const emptyKnown = snapshot.individuals.find(
    (individual) =>
      individual.equippedMovesKnown &&
      individual.learnedMovesKnown &&
      individual.equippedMoves.length === 0 &&
      individual.learnedMoves.length === 0,
  );
  check(alternate && damageIndividual && emptyKnown, 'A fixture não cobre forma alternativa, cálculo e listas vazias conhecidas.');
  check(
    damageIndividual.speciesId === 'cobblemon:gardevoir' &&
      damageIndividual.formId === 'normal' &&
      damageIndividual.observed.ability === 'cobblemon:synchronize',
    'A captura sintética não exercita Gardevoir normal com Synchronize no fluxo de dano.',
  );
  check(
    team.some((individual) => individual.uuid === alternate.uuid),
    'O indivíduo de forma alternativa não está na equipe sintética.',
  );

  await selectIndividual(contents, alternate.uuid);
  await openCaptureDetails(contents);
  check((await selectedUuid(contents)) === alternate.uuid, 'A ficha exibiu outro UUID para a espécie repetida.');
  const expectedLocation = alternate.location.container === 'party' ? `Equipe · slot ${alternate.location.slot + 1}` : null;
  const detailText = await evaluate(contents, 'document.querySelector(\'[data-testid="individual-details"]\').innerText');
  check(
    expectedLocation !== null && detailText.includes(expectedLocation) && !/posição \d/.test(detailText),
    'A ficha não mostra o slot em numeração a partir de 1.',
  );
  const alternateArtwork = await evaluate(
    contents,
    `(() => {
    const figure = document.querySelector('[data-testid="individual-details"] figure[data-artwork]');
    return {
      source: figure?.dataset.artwork || null,
      marked: Boolean(figure?.querySelector('[role="img"][aria-label="Sem arte da forma"]')),
      caption: figure?.querySelector('figcaption')?.textContent.trim() || null,
    };
  })()`,
  );
  check(
    alternateArtwork.source === 'base-form' && alternateArtwork.marked,
    'A forma alternativa não mostrou a arte da forma normal marcada como tal.',
  );
  const unknownStats = await evaluate(
    contents,
    `(() => {
    const rows = [...document.querySelectorAll('[data-testid="individual-details"] [data-stat]')];
    return {
      count: rows.length,
      values: rows.map(row => row.querySelector('b')?.textContent.trim() ?? ''),
      potentials: rows.map(row => row.querySelector('[role="img"]')?.getAttribute('aria-label') ?? ''),
    };
  })()`,
  );
  check(
    unknownStats.count === 6 &&
      unknownStats.values.every((value) => value === '—') &&
      unknownStats.potentials.every((label) => label.includes('desconhecido')),
    'Os fatos desconhecidos foram confundidos com valores numéricos zero.',
  );
  const unknownMoveState = await evaluate(
    contents,
    `document.querySelector('[data-testid="individual-details"] section[aria-label="Golpes"]')?.innerText || ''`,
  );
  check(unknownMoveState.includes('Lista de golpes não capturada.'), 'Listas desconhecidas não foram apresentadas como desconhecidas.');

  await navigate(contents, 'PC');
  await waitFor(
    contents,
    `document.querySelectorAll('[data-testid="collection"] [data-individual-id]').length === ${pc.length}`,
    'coleção do PC',
  );
  const pcIds = await evaluate(
    contents,
    "[...document.querySelectorAll('[data-testid=collection] [data-individual-id]')].map(node => node.dataset.individualId)",
  );
  assert.deepEqual(new Set(pcIds), idSet(pc), 'A rota PC não corresponde aos UUIDs capturados.');
  await selectIndividual(contents, emptyKnown.uuid);
  await openCaptureDetails(contents);
  check((await selectedUuid(contents)) === emptyKnown.uuid, 'A ficha do PC não manteve o UUID selecionado.');
  const missingShiny = await detailArtworkState(contents);
  check(
    emptyKnown.shiny === true && missingShiny.shiny === 'shiny-missing' && missingShiny.marked.includes('Sem arte shiny'),
    'Shiny sem arte shiny deve mostrar a arte normal marcada "Sem arte shiny" (nunca como se fosse a shiny).',
  );
  const zeroMoveStates = await evaluate(
    contents,
    `document.querySelector('[data-testid="individual-details"] section[aria-label="Golpes"]')?.innerText || ''`,
  );
  check(
    zeroMoveStates.includes('Nenhum golpe registrado nesta captura.'),
    'Uma lista conhecida vazia não foi distinguida de uma lista não capturada.',
  );
  const zeroStats = await evaluate(
    contents,
    `(() => [...document.querySelectorAll('[data-testid="individual-details"] [data-stat]')]
    .map(row => ({value: row.querySelector('b')?.textContent.trim(), iv: row.dataset.iv, ev: row.dataset.ev})))()`,
  );
  check(
    zeroStats.length === 6 && zeroStats.every((row) => row.value !== null && row.iv === '0' && row.ev === '0'),
    'Valores numéricos zero não foram mantidos como fatos conhecidos.',
  );

  await navigate(contents, 'Ajuda e diagnóstico');
  await waitFor(contents, 'Boolean(document.querySelector(\'[aria-labelledby="help-title"]\'))', 'rota Ajuda e diagnóstico');
  await navigate(contents, 'Equipe');
  await waitFor(contents, 'Boolean(document.querySelector(\'[data-testid="collection"]\'))', 'retorno à equipe após diagnóstico');
  await selectIndividual(contents, damageIndividual.uuid);
  await openCaptureDetails(contents);
  check((await selectedUuid(contents)) === damageIndividual.uuid, 'A espécie repetida selecionou outro indivíduo pelo UUID.');
  const shinyArt = await detailArtworkState(contents);
  check(
    damageIndividual.shiny === true && shinyArt.shiny === 'shiny' && shinyArt.marked.includes('Shiny'),
    'Shiny com arte shiny deve mostrar a arte shiny com o selo.',
  );
  const evView = await evaluate(
    contents,
    `(() => {
    const details = document.querySelector('[data-testid="individual-details"]');
    const rows = [...(details?.querySelectorAll('[data-stat]') || [])];
    return {
      text: details?.innerText || '',
      ivs: rows.map(row => row.dataset.iv),
      evs: rows.map(row => row.dataset.ev),
    };
  })()`,
  );
  check(
    evView.text.includes('Pontos de treino 510/510') && JSON.stringify(evView.evs) === JSON.stringify(['6', '0', '0', '252', '0', '252']),
    'Os EVs 252/252/6 do indivíduo sintético não aparecem no total da ficha.',
  );
  check(
    evView.ivs.every((value) => /^\d+$/.test(value) && Number(value) <= 31),
    'Os IVs não aparecem como números de 0 a 31.',
  );
  await clickTab(contents, 'Golpes');
  const plannerText = () =>
    evaluate(
      contents,
      `(() => {
        const root = document.querySelector('[role="dialog"]') || document.querySelector('[data-testid="individual-details"]');
        return [...(root?.querySelectorAll('section') ?? [])]
          .find(section => section.querySelector('h4')?.textContent?.trim() === 'Planejar troca')?.innerText || '';
      })()`,
    );
  check(
    (await plannerText()).includes('1. Clique no golpe equipado que sairia.'),
    'A troca não instruiu a escolher o golpe equipado primeiro.',
  );
  await pickOption(contents, 'Slot equipado para a prévia', 'Slot 1 · Tackle');
  check(
    (await plannerText()).includes('2. Agora clique no golpe aprendido que entraria no lugar de Tackle.'),
    'A troca não instruiu a escolher o golpe aprendido depois do slot.',
  );
  await pickOption(contents, 'Golpe aprendido para a proposta', 'Seed Bomb');
  await waitFor(contents, 'Boolean(document.querySelector(\'[aria-label="Prévia da troca planejada"]\'))', 'prévia de troca antes/depois');
  const preview = await evaluate(
    contents,
    `(() => {
    const panel = document.querySelector('[aria-label="Prévia da troca planejada"]');
    return {text: panel?.innerText || '', values: [...(panel?.querySelectorAll('strong') || [])].map(node => node.textContent.trim())};
  })()`,
  );
  check(
    preview.values.length === 2 && preview.values[0] === 'Tackle' && preview.values[1] === 'Seed Bomb',
    'A prévia não corresponde aos golpes do UUID escolhido.',
  );
  await capture(window, screenshotPaths.preview, '[aria-label="Prévia da troca planejada"]');
  console.log('PASS preview de troca sintética e screenshot em diagnostics');

  await clickButton(contents, 'Abrir cálculo de dano');
  await waitFor(contents, "Boolean(document.querySelector('.real-damage-planner'))", 'navegação da prévia ao cálculo de dano');
}

/**
 * A "Comparação fixa" saiu do menu, mas as conferências do worker continuam: agora pela ponte,
 * sem tela, cobrindo resultado, cancelamento, resposta antiga e falha.
 */
async function exerciseDemoComparison(contents) {
  const form = {targetSpecies: 'cobblemon:floatzel', targetLevel: 20, candidateMove: 'cobblemon:thunderbolt'};
  const request = (jobId, revision) => JSON.stringify({jobId, revision, form});

  await evaluate(contents, "window.cobblemonCompanion.test.setBehavior('normal')");
  const current = await evaluate(contents, `window.cobblemonCompanion.calculate(${request('harness-demo-current', 0)})`);
  check(current?.status === 'current' && Boolean(current.result), 'A comparação fixa não devolveu um resultado atual pela ponte.');
  check(
    current.result.candidate.moveId === 'cobblemon:thunderbolt' && current.result.current.min === 36 && current.result.candidate.min === 50,
    'A comparação fixa deixou de devolver 36/50 do worker.',
  );
  console.log('PASS comparação fixa pela ponte: resultado 36/50');

  await evaluate(contents, "window.cobblemonCompanion.test.setBehavior('delay')");
  const cancelled = await evaluate(
    contents,
    `(async () => {
    const jobId = 'harness-demo-cancel';
    const pending = window.cobblemonCompanion.calculate(${request('harness-demo-cancel', 1)});
    await new Promise((resolve) => setTimeout(resolve, 80));
    await window.cobblemonCompanion.cancel(jobId);
    return pending;
  })()`,
  );
  check(cancelled?.status === 'cancelled' && !cancelled.result, 'O cancelamento da comparação fixa devolveu um resultado.');
  console.log('PASS comparação fixa cancelada pela ponte sem resultado');

  await evaluate(contents, "window.cobblemonCompanion.test.setBehavior('delay')");
  const pair = await evaluate(
    contents,
    `(async () => {
    const first = window.cobblemonCompanion.calculate(${request('harness-demo-stale-1', 2)});
    await new Promise((resolve) => setTimeout(resolve, 100));
    const second = window.cobblemonCompanion.calculate(${request('harness-demo-stale-2', 3)});
    return Promise.all([first, second]);
  })()`,
  );
  check(
    pair[0]?.status === 'stale' && pair[1]?.status === 'current' && Boolean(pair[1].result),
    `A resposta antiga da comparação fixa não foi marcada stale nem a atual preservada (${JSON.stringify(
      pair.map((item) => ({status: item?.status, jobId: item?.jobId, hasResult: Boolean(item?.result)})),
    )}).`,
  );
  console.log('PASS comparação fixa: resposta antiga marcada stale e a atual preservada');

  await evaluate(contents, "window.cobblemonCompanion.test.setBehavior('failure')");
  const failed = await evaluate(contents, `window.cobblemonCompanion.calculate(${request('harness-demo-failure', 4)})`);
  check(
    failed?.status === 'failed' && /Falha de fixture solicitada pelo harness/.test(failed.error || ''),
    'A falha sintética da comparação fixa não chegou pela ponte.',
  );
  check(!failed.result, 'A falha da comparação fixa publicou um resultado.');
  await evaluate(contents, "window.cobblemonCompanion.test.setBehavior('normal')");
  console.log('PASS comparação fixa: falha do worker sem resultado anterior');
}

const DEMO_SEAL_TEXT = 'Demonstração · dados de exemplo';
const IPC_READ_PLAYER_SNAPSHOT = 'companion:read-player-snapshot';
const demoSealVisible = `[...document.querySelectorAll('header span')].some(node => node.textContent.trim() === ${JSON.stringify(DEMO_SEAL_TEXT)} && node.getClientRects().length > 0)`;

async function assertDemoSeal(contents, where) {
  await waitFor(contents, demoSealVisible, `selo da demonstração em ${where}`);
}

/**
 * Limite do harness: em modo de teste o main devolve a fixture, então a falha de leitura é injetada trocando, UMA vez, o handler
 * IPC real de readPlayerSnapshot por um que rejeita (o renderer recebe o erro pela ponte verdadeira), e recarregando a janela.
 */
async function forceReadError(window) {
  const contents = window.webContents;
  const original = ipcHandlers.get(IPC_READ_PLAYER_SNAPSHOT);
  check(typeof original === 'function', 'O handler IPC de leitura do snapshot não foi capturado.');
  ipcMain.removeHandler(IPC_READ_PLAYER_SNAPSHOT);
  realIpcHandle(IPC_READ_PLAYER_SNAPSHOT, () => {
    ipcMain.removeHandler(IPC_READ_PLAYER_SNAPSHOT);
    realIpcHandle(IPC_READ_PLAYER_SNAPSHOT, original);
    throw new Error('Não encontramos o config.json. Copie o config.example.json e informe a pasta do servidor.');
  });
  contents.reload();
  await waitFor(
    contents,
    `[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Abrir demonstração') && /A leitura não foi concluída/.test(document.body.innerText)`,
    'estado de erro de leitura com o atalho para a demonstração',
  );
  const errorText = await evaluate(contents, 'document.body.innerText');
  check(/Não encontramos o config\.json/.test(errorText), 'O erro de leitura injetado não chegou ao renderer.');
  check(!/Error invoking remote method/.test(errorText), 'O prefixo técnico do Electron apareceu na tela de erro.');
  check(!(await evaluate(contents, demoSealVisible)), 'O selo da demonstração apareceu antes de abrir a demonstração.');
}

async function exerciseDemoSource(window) {
  // A demonstração compara com o protótipo: sem os ícones de tipo a etiqueta volta na linha do golpe e a captura mente.
  check(
    typeIconsAvailable,
    'A demonstração exige public/types com os 18 ícones de tipo (npm run prepare:ui-assets); sem a pasta não dá para conferir a tela.',
  );
  const contents = window.webContents;
  contents.setZoomFactor(1);
  window.setContentSize(1440, 900);
  await waitFor(contents, 'window.innerWidth === 1440', 'viewport 1440 da demonstração');

  await forceReadError(window);
  await capture(window, screenshotPaths.demoError, '[role="alert"]');
  console.log('PASS erro de leitura injetado chega ao renderer com o atalho "Abrir demonstração"');

  // Deixa a leitura da tela de erro terminar antes do espião: o que interessa é a demonstração aberta.
  await delay(600);
  // Espião ligado só daqui até depois de sair da demonstração; o canário prova que ele enxerga config.json.
  fsSpy.active = true;
  fsSpy.touched.length = 0;
  fsSpy.violations.length = 0;
  fs.existsSync(path.join(repoRoot, 'config.json'));
  check(
    fsSpy.violations.some((entry) => /config\.json/.test(entry)),
    'O espião de fs não registrou o acesso canário a config.json.',
  );
  fsSpy.violations.length = 0;

  await clickButton(contents, 'Abrir demonstração');
  await assertDemoSeal(contents, 'Guia');
  const header = await evaluate(
    contents,
    `(() => {
    const header = document.querySelector('header');
    const text = header?.innerText || '';
    return {
      text,
      switches: header?.querySelectorAll('[role="switch"], input[type="checkbox"]').length ?? -1,
      exit: [...(header?.querySelectorAll('button') || [])].some(button => button.textContent.trim() === 'Sair da demonstração'),
    };
  })()`,
  );
  check(header.exit, 'O cabeçalho da demonstração não tem "Sair da demonstração".');
  check(
    header.switches === 0 && !/Atualizar|Captura/.test(header.text.replace(DEMO_SEAL_TEXT, '')),
    `O cabeçalho da demonstração manteve Switch, Captura ou Atualizar: ${header.text}`,
  );
  check(
    !/A fonte de dados foi trocada/.test(await evaluate(contents, 'document.body.innerText')),
    'A entrada na demonstração exibiu "A fonte de dados foi trocada".',
  );
  console.log('PASS demonstração aberta pelo main real: selo, cabeçalho sem Switch/Captura/Atualizar e com "Sair da demonstração"');

  // Guia: Trainer Card e Golpes. Limite: o guia do modo de teste é a fixture, sem Brock; usa os treinadores sintéticos.
  await navigate(contents, 'Guia');
  await waitFor(contents, 'Boolean(document.querySelector(\'[aria-label="Trainer Card"]\'))', 'Trainer Card na demonstração');
  await assertDemoSeal(contents, 'Trainer Card');
  await capture(window, screenshotPaths.demoGuide, '[aria-label="Trainer Card"]');
  // Motor real na demonstração: 6 da party contra os 30 adversários da faixa, sem fixture.
  const outlook = await evaluate(
    contents,
    `(async () => {
      const snapshot = await window.cobblemonCompanion.readPlayerSnapshot();
      const started = performance.now();
      const result = await window.cobblemonCompanion.buildTeamOutlook({
        sources: snapshot.sources.map(({kind, sha256}) => ({kind, sha256})),
        goal: {kind: 'pve'},
        levelCap: null,
      });
      return {
        members: result.members.length,
        opponents: result.opponents.length,
        aligned: result.members.every((member) => member.wins.length === result.opponents.length),
        ms: Math.round(performance.now() - started),
      };
    })()`,
  );
  check(
    outlook.members === 6 && outlook.opponents === 30 && outlook.aligned,
    `A perspectiva da equipe na demonstração veio com ${outlook.members} membros e ${outlook.opponents} adversários.`,
  );
  check(outlook.ms < 60_000, `A perspectiva da equipe demorou ${outlook.ms} ms.`);
  console.log(`PASS perspectiva da equipe em demonstração: ${outlook.members} membros, ${outlook.opponents} adversários, ${outlook.ms} ms`);

  // PvE da demonstração: três resoluções sem rolagem, seis linhas e troca do detalhe sem mudar a altura.
  await evaluate(
    contents,
    `[...document.querySelectorAll('[aria-label="Objetivo do guia"] label')].find((node) => node.textContent.trim() === 'PvE geral')?.click()`,
  );
  await waitFor(
    contents,
    `document.querySelectorAll('[aria-label="Sua equipe"] > li button').length === 6 && Boolean(document.querySelector('ul[aria-label="Golpes do membro"] > li'))`,
    'PvE da demonstração com seis linhas e golpes',
  );
  await delay(400);
  const teamArts = await evaluate(
    contents,
    `[...document.querySelectorAll('[aria-label="Sua equipe"] figure[data-artwork]')].map((figure) => {
      const img = figure.querySelector('img');
      return {
        art: figure.dataset.artwork,
        src: img?.getAttribute('src') ?? null,
        complete: img?.complete ?? null,
        naturalWidth: img?.naturalWidth ?? null,
      };
    })`,
  );
  check(
    teamArts.length === 12 && teamArts.every((art) => art.art !== 'none' && art.complete === true && art.naturalWidth > 0),
    `As artes da equipe no PvE não carregaram: ${JSON.stringify(teamArts.filter((art) => art.art === 'none' || art.complete !== true))}`,
  );
  const pveDock = await evaluate(
    contents,
    `[...document.querySelectorAll('[aria-label="Ferramentas do guia"] [data-tool]')].map((tab) => tab.dataset.tool)`,
  );
  check(
    pveDock.length === 3 && !pveDock.includes('moves') && !pveDock.includes('battle'),
    `O dock do PvE manteve Golpes/Plano de batalha: ${pveDock.join(', ')}`,
  );
  for (const layout of [
    {width: 1280, height: 680, shot: 'pve-1280x680.png'},
    {width: 1568, height: 742, shot: 'pve-1568x742.png'},
    {width: 1568, height: 880, shot: 'pve-1568x880.png'},
  ]) {
    window.setContentSize(layout.width, layout.height);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport PvE ${layout.width}x${layout.height}`);
    const metrics = await evaluate(
      contents,
      `(() => {
        const hero = document.querySelector('[aria-label="Objetivo PvE"]');
        const board = hero?.querySelector('[aria-label="Adversários da faixa"]');
        return {
          heroScroll: hero ? hero.scrollHeight - hero.clientHeight : -1,
          heroOverflow: hero ? hero.scrollWidth - hero.clientWidth : -1,
          pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          pageScroll: document.documentElement.scrollHeight > document.documentElement.clientHeight,
          rows: [...(hero?.querySelectorAll('[aria-label="Sua equipe"] > li button') ?? [])].map((row) => Math.round(row.getBoundingClientRect().height)),
          boardCells: board?.querySelectorAll('button').length ?? 0,
        };
      })()`,
    );
    check(metrics.heroScroll <= 1, `O PvE em ${layout.width}x${layout.height} rolou ${metrics.heroScroll}px dentro do cartão.`);
    check(metrics.heroOverflow <= 1, `O PvE em ${layout.width}x${layout.height} estourou ${metrics.heroOverflow}px na horizontal.`);
    check(!metrics.pageOverflow && !metrics.pageScroll, `O PvE em ${layout.width}x${layout.height} gerou rolagem na página.`);
    check(
      metrics.rows.length === 6 && metrics.rows.every((height) => height > 0),
      `As seis linhas do PvE em ${layout.width}x${layout.height} não têm altura.`,
    );
    check(metrics.boardCells > 0, `A grade de adversários do PvE em ${layout.width}x${layout.height} ficou vazia.`);
    await assertScreenStructure(contents, 'equipe', `${layout.width}x${layout.height}`);
    await capture(window, path.join(runDirectory, layout.shot), '[aria-label="Objetivo PvE"]');
  }
  const selection = await evaluate(
    contents,
    `(async () => {
      const rows = [...document.querySelectorAll('[aria-label="Sua equipe"] > li button')];
      const heights = [];
      const names = [];
      for (const row of rows) {
        row.click();
        await new Promise((resolve) => setTimeout(resolve, 60));
        heights.push(Math.round(document.querySelector('ul[aria-label="Golpes do membro"]').getBoundingClientRect().height));
        names.push(document.querySelector('[aria-label="Objetivo PvE"] h3')?.textContent ?? '');
      }
      return {heights, names, distinct: new Set(names).size};
    })()`,
  );
  check(
    selection.heights.every((height) => height === selection.heights[0]),
    `Selecionar as seis linhas mudou a altura dos golpes: ${selection.heights.join(', ')}.`,
  );
  check(selection.distinct >= 5, `Selecionar as seis linhas trocou o detalhe em só ${selection.distinct} casos.`);
  console.log('PASS PvE da demonstração: sem rolagem em 1280x680, 1568x742 e 1568x880, seis linhas e detalhe que troca sem mudar a altura');

  // Capturas com os dados cheios da demonstração em PvE.
  await selectGuideTab(contents, 'Capturas');
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Crescem com você"], [aria-label="Já chegam fortes"]'))`,
    'sugestões de captura da demonstração',
  );
  for (const layout of [
    {width: 1568, height: 742, shot: 'capturas-demo-1568x742.png'},
    {width: 1280, height: 680, shot: 'capturas-demo-1280x680.png'},
  ]) {
    window.setContentSize(layout.width, layout.height);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport das capturas ${layout.width}x${layout.height}`);
    await assertScreenStructure(contents, 'captures', `${layout.width}x${layout.height}`);
    await capture(window, path.join(runDirectory, layout.shot), '[aria-label="Trainer Card"]');
  }
  console.log('PASS Capturas da demonstração em 1568x742 e 1280x680');

  // Evoluir e treinar: trilha, pinos com dica e as três resoluções sem rolagem.
  await selectGuideTab(contents, 'Evoluir e treinar');
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Trilha de evolução e treino"]')) && Boolean(document.querySelector('section[aria-label="Atributos"]')) && Boolean(document.querySelector('section[aria-label="Como treinar"]'))`,
    'trilha e detalhe de evoluir e treinar na demonstração',
  );
  for (const layout of [
    {width: 1280, height: 680, shot: 'growth-1280x680.png'},
    {width: 1568, height: 742, shot: 'growth-1568x742.png'},
    {width: 1568, height: 880, shot: 'growth-1568x880.png'},
  ]) {
    window.setContentSize(layout.width, layout.height);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport de evoluir e treinar ${layout.width}x${layout.height}`);
    const metrics = await evaluate(
      contents,
      `(() => {
        const tool = document.querySelector('[aria-label="Ferramenta do guia"]');
        return {
          toolScroll: tool ? tool.scrollHeight - tool.clientHeight : -1,
          toolOverflow: tool ? tool.scrollWidth - tool.clientWidth : -1,
          rows: document.querySelectorAll('[aria-label="Trilha de evolução e treino"] ol > li').length,
          pageScroll: document.documentElement.scrollHeight > document.documentElement.clientHeight,
        };
      })()`,
    );
    check(metrics.toolScroll <= 1, `Evoluir e treinar em ${layout.width}x${layout.height} rolou ${metrics.toolScroll}px.`);
    check(metrics.toolOverflow <= 1, `Evoluir e treinar em ${layout.width}x${layout.height} estourou na horizontal.`);
    check(!metrics.pageScroll, `Evoluir e treinar em ${layout.width}x${layout.height} gerou rolagem na página.`);
    check(metrics.rows === 6, `A trilha em ${layout.width}x${layout.height} mostrou ${metrics.rows} linhas.`);
    await assertScreenStructure(contents, 'growth', `${layout.width}x${layout.height}`);
    const pinIssues = await evaluate(
      contents,
      `(() => {
        const rows = [...document.querySelectorAll('[aria-label="Trilha de evolução e treino"] ol > li')];
        const issues = [];
        for (const row of rows) {
          const bounds = row.getBoundingClientRect();
          const arts = [...row.querySelectorAll('figure[data-artwork]')].map((art) => art.getBoundingClientRect());
          for (const pin of row.querySelectorAll('[data-pin]')) {
            const box = pin.getBoundingClientRect();
            const name = pin.querySelector('[data-rich-tip-label]')?.getAttribute('data-rich-tip-label') ?? pin.innerText.trim();
            if (box.left < bounds.left - 1 || box.right > bounds.right + 1 || box.top < bounds.top - 1 || box.bottom > bounds.bottom + 1) {
              issues.push({kind: 'linha', pin: name});
            }
            for (const art of arts) {
              const width = Math.min(box.right, art.right) - Math.max(box.left, art.left);
              const height = Math.min(box.bottom, art.bottom) - Math.max(box.top, art.top);
              if (width > 1 && height > 1) issues.push({kind: 'arte', pin: name});
            }
          }
        }
        return issues;
      })()`,
    );
    check(
      pinIssues.length === 0,
      `Pino fora da linha do dono ou sobre a arte em ${layout.width}x${layout.height}: ${JSON.stringify(pinIssues)}`,
    );
    await capture(window, path.join(runDirectory, layout.shot), '[aria-label="Trilha de evolução e treino"]');
  }
  const pinTip = await evaluate(
    contents,
    `(() => {
      const pin = document.querySelector('[aria-label="Trilha de evolução e treino"] [data-rich-tip]');
      if (!pin) return {found: false};
      pin.focus({focusVisible: true});
      return {found: true, visible: pin.matches(':focus-visible'), label: pin.getAttribute('data-rich-tip-label')};
    })()`,
  );
  check(pinTip.found && pinTip.visible, 'O pino de golpe da trilha não é alcançável pelo teclado.');
  await delay(150);
  const pinTipContent = await evaluate(contents, `document.querySelector('[role="tooltip"]')?.innerText ?? ''`);
  check(pinTipContent.length > 10, 'A dica do pino de golpe não abriu com o foco do teclado.');
  await evaluate(
    contents,
    `document.querySelector('[role="tooltip"]')?.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))`,
  );
  await delay(100);
  check(!(await evaluate(contents, `Boolean(document.querySelector('[role="tooltip"]'))`)), 'Esc não fechou a dica do pino.');
  console.log('PASS Evoluir e treinar: sem rolagem em 1280x680, 1568x742 e 1568x880, seis linhas e dica do pino no teclado');
  await evaluate(
    contents,
    `[...document.querySelectorAll('[aria-label="Objetivo do guia"] label')].find((node) => node.textContent.trim() === 'Campanha')?.click()`,
  );
  await waitFor(
    contents,
    `!document.querySelector('[aria-label="Objetivo PvE"]') && Boolean(document.querySelector('[aria-label="Trainer Card"]'))`,
    'volta para a campanha da demonstração',
  );
  // O próximo desafio da campanha de demonstração já vem montado; as abas usam o motor real com a fixture de snapshot.
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Ferramentas do guia"] [role="tab"][aria-label="Golpes"]:not([aria-disabled="true"])'))`,
    'aba Golpes habilitada na demonstração',
  );
  await selectGuideTab(contents, 'Golpes');
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Trainer Card"] section[aria-label="Veredito"]'))`,
    'Golpes da demonstração carregados',
  );
  await assertDemoSeal(contents, 'Golpes da demonstração');
  const variablePower = await evaluate(
    contents,
    `(() => {
      const row = document.querySelector('[aria-label="Lista de golpes"] li[data-move-id*="lowkick"]');
      return row
        ? {text: row.innerText, bars: row.querySelectorAll('[data-mode="damage"]').length}
        : null;
    })()`,
  );
  check(
    variablePower !== null &&
      /\d+%/.test(variablePower.text) &&
      /do HP/.test(variablePower.text) &&
      /varia/.test(variablePower.text) &&
      variablePower.bars === 1,
    `Low Kick perdeu o dano calculado ou o "varia" do poder: ${JSON.stringify(variablePower)}`,
  );
  const fixedDamage = await evaluate(
    contents,
    `(() => {
      const row = document.querySelector('[aria-label="Lista de golpes"] li[data-move-id*="seismictoss"]');
      return row?.innerText ?? null;
    })()`,
  );
  check(
    fixedDamage !== null && fixedDamage.includes('Dano fixo') && /\d+%/.test(fixedDamage) && fixedDamage.includes('do HP'),
    `Seismic Toss não mostrou "Dano fixo" junto do dano: ${fixedDamage}`,
  );
  for (const tabLabel of ['Plano de batalha', 'Evoluir e treinar', 'Capturas']) {
    await selectGuideTab(contents, tabLabel);
    await delay(600);
    check(
      !(await evaluate(contents, 'Boolean(document.querySelector(\'[data-testid="app-error"]\'))')),
      `A aba ${tabLabel} derrubou o app na demonstração.`,
    );
    await assertDemoSeal(contents, `aba ${tabLabel}`);
  }
  // Captura da tela de golpes com os dados cheios da demonstração (não a fixture).
  await selectGuideTab(contents, 'Golpes');
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Trainer Card"] section[aria-label="Veredito"]'))`,
    'Golpes da demonstração para captura',
  );
  for (const layout of [
    {width: 1280, height: 680, shot: screenshotPaths.golpesDemo1280},
    {width: 1568, height: 742, shot: screenshotPaths.golpesDemo1568},
  ]) {
    window.setContentSize(layout.width, layout.height);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport dos golpes ${layout.width}x${layout.height}`);
    await assertScreenStructure(contents, 'golpes', `${layout.width}x${layout.height}`);
    await capture(window, layout.shot, '[aria-label="Trainer Card"]');
  }
  console.log('PASS Guia em demonstração: Trainer Card, Golpes e plano/evolução/captura/treino abrem sem erro, com selo');

  await navigate(contents, 'Equipe');
  await waitFor(
    contents,
    "document.querySelectorAll('[data-testid=collection] [data-individual-id]').length > 0",
    'equipe da demonstração',
  );
  await assertDemoSeal(contents, 'Equipe');
  for (const layout of [
    {width: 1280, height: 680, shot: screenshotPaths.demoTeam1280},
    {width: 1568, height: 742, shot: screenshotPaths.demoTeam1568},
  ]) {
    window.setContentSize(layout.width, layout.height);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport da equipe ${layout.width}x${layout.height}`);
    await assertScreenStructure(contents, 'colecao', `${layout.width}x${layout.height}`);
    await capture(window, layout.shot, '[data-testid="collection"]');
  }

  await navigate(contents, 'PC');
  await waitFor(contents, "document.querySelectorAll('[data-testid=collection] [data-individual-id]').length > 0", 'PC da demonstração');
  await assertDemoSeal(contents, 'PC');
  const boxState = await evaluate(
    contents,
    `(() => {
    const root = document.querySelector('[data-testid=collection]');
    return {
      title: root?.querySelector('header strong')?.textContent.trim() ?? '',
      arrows: [...(root?.querySelectorAll('button') ?? [])].filter((button) => /Caixa (anterior|seguinte)/.test(button.getAttribute('aria-label') ?? '')).length,
      cells: root?.querySelectorAll('[data-individual-id]').length ?? 0,
    };
  })()`,
  );
  check(
    /^Caixa \d+/.test(boxState.title) && boxState.arrows === 2 && boxState.cells > 0,
    `O PC da demonstração não mostrou uma caixa com setas (título: ${boxState.title}).`,
  );
  await assertScreenStructure(contents, 'pc', 'demonstração');
  for (const layout of [
    {width: 1280, height: 680, shot: screenshotPaths.demoPc1280},
    {width: 1568, height: 742, shot: screenshotPaths.demoPc1568},
  ]) {
    window.setContentSize(layout.width, layout.height);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport do PC ${layout.width}x${layout.height}`);
    await assertScreenStructure(contents, 'pc', `${layout.width}x${layout.height}`);
    await capture(window, layout.shot, '[data-testid="collection"]');
  }

  const firstUuid = await evaluate(
    contents,
    "document.querySelector('[data-testid=collection] [data-individual-id]').dataset.individualId",
  );
  await selectIndividual(contents, firstUuid);
  await assertDemoSeal(contents, 'Ficha');
  for (const layout of [
    {width: 1280, height: 680, shot: screenshotPaths.demoFicha1280},
    {width: 1568, height: 742, shot: screenshotPaths.demoFicha1568},
  ]) {
    window.setContentSize(layout.width, layout.height);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport da ficha ${layout.width}x${layout.height}`);
    await capture(window, layout.shot, '[data-testid="individual-details"]');
    await assertScreenStructure(contents, 'ficha', `${layout.width}x${layout.height}`);
  }
  console.log('PASS Equipe, PC (uma caixa com setas) e Ficha em demonstração com selo');

  // Eevee: até três finais empilhados na ficha do PC (Caixa 3).
  for (let step = 0; step < 2; step += 1) {
    await evaluate(contents, `document.querySelector('button[aria-label="Caixa seguinte"]')?.click()`);
    await waitFor(
      contents,
      `document.querySelector('[data-testid=collection] header strong')?.textContent.trim() === 'Caixa ${step + 2}'`,
      `Caixa ${step + 2}`,
    );
  }
  const eeveeUuid = await evaluate(
    contents,
    `[...document.querySelectorAll('[data-testid=collection] [data-individual-id]')]
      .find((node) => (node.getAttribute('aria-label') ?? '').startsWith('Eevee'))?.dataset.individualId ?? null`,
  );
  check(eeveeUuid !== null, 'O Eevee da demonstração não apareceu na Caixa 3.');
  await selectIndividual(contents, eeveeUuid);
  await waitFor(contents, `document.querySelectorAll('[aria-label="Evoluções possíveis"] > div').length === 3`, 'três finais do Eevee');
  await assertScreenStructure(contents, 'ficha', 'eevee');
  await capture(window, screenshotPaths.eeveeBranches, '[data-testid="individual-details"]');
  console.log('PASS Ficha do Eevee: três finais empilhados com o selo do item');

  // O Dano da demonstração usa um membro da party com quatro golpes (Pikachu), não o Eevee do PC.
  await navigate(contents, 'Equipe');
  await waitFor(contents, "document.querySelectorAll('[data-testid=collection] [data-individual-id]').length > 0", 'equipe antes do Dano');
  const partyUuid = await evaluate(
    contents,
    "document.querySelector('[data-testid=collection] [data-individual-id]')?.dataset.individualId ?? null",
  );
  check(partyUuid !== null, 'A equipe da demonstração ficou vazia antes do Dano.');
  await selectIndividual(contents, partyUuid);

  await navigate(contents, 'Dano');
  await waitFor(contents, "Boolean(document.querySelector('.real-damage-form'))", 'formulário de dano na demonstração');
  await assertDemoSeal(contents, 'Dano');
  const gate = await evaluate(
    contents,
    `(() => ({
    checks: document.querySelectorAll('.real-confirmations input[type="checkbox"]').length,
  }))()`,
  );
  check(gate.checks === 5, 'O Dano da demonstração não apresentou as cinco confirmações.');
  await chooseComboBox(contents, 'Pokémon', 'Abra');
  await setLabeledInput(contents, 'Nível', '50');
  await chooseSelect(contents, 'Natureza', 'Modest');
  await openDamageManual(contents);
  await chooseSelect(contents, 'Habilidade', 'Synchronize');
  for (const label of ['HP', 'Ataque', 'Defesa', 'Ataque especial', 'Defesa especial', 'Velocidade']) {
    await setLabeledInput(contents, label, '31', 'Potencial · 0–31');
    await setLabeledInput(contents, label, '0', 'Pontos de treino · 0–252, soma até 510');
  }
  await clickButton(contents, 'Ajustar à mão');
  await delay(80);
  for (let index = 0; index < 5; index += 1) {
    await evaluate(contents, `document.querySelectorAll('.real-confirmations input[type="checkbox"]')[${index}].click()`);
  }
  await waitFor(
    contents,
    `([...document.querySelectorAll('.real-damage-planner button')].find(button => button.textContent.trim() === 'Calcular o dano'))?.disabled === false`,
    'cinco confirmações da demonstração',
  );
  await clickButton(contents, 'Calcular o dano');
  await waitFor(
    contents,
    "Boolean(document.querySelector('.real-damage-result') || document.querySelector('.real-damage-error'))",
    'cálculo de dano na demonstração',
  );
  check(
    await evaluate(contents, "Boolean(document.querySelector('.real-damage-result')) && !document.querySelector('.real-damage-error')"),
    'O cálculo de dano na demonstração falhou.',
  );
  await assertDemoSeal(contents, 'resultado do Dano');
  await assertScreenStructure(contents, 'dano', 'demonstração');
  // Capturas finais do Dano com a demonstração: dois tamanhos, arte real e as cinco confirmações.
  for (const layout of [
    {width: 1280, height: 680, shot: screenshotPaths.demoDamage1280},
    {width: 1568, height: 742, shot: screenshotPaths.demoDamage1568},
  ]) {
    window.setContentSize(layout.width, layout.height);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport do Dano ${layout.width}x${layout.height}`);
    await assertScreenStructure(contents, 'dano', `${layout.width}x${layout.height}`);
    await capture(window, layout.shot, '.real-damage-planner');
  }
  console.log('PASS Dano em demonstração: cinco confirmações e cálculo concluído, com capturas em 1280x680 e 1568x742');

  // setAutoRefresh em demonstração só guarda a vontade do usuário: o estado do monitor do save fica intocado (no modo de teste não
  // há watcher; o sinal observável é `autoRefresh.enabled`, que o gancho de simulação consulta) e nenhum fs.watch é aberto.
  // O push simulado do save, que chega ao renderer com enabled ainda ligado, não pode sobrescrever os dados de exemplo.
  await evaluate(contents, 'window.cobblemonCompanion.setAutoRefresh(false)');
  const simulated = await evaluate(contents, 'window.cobblemonCompanion.test.simulateSnapshotChange()');
  check(simulated?.sent === true, 'setAutoRefresh(false) em demonstração mexeu no monitor do save.');
  await delay(150);
  await assertDemoSeal(contents, 'depois de um push tardio do save');
  check(!fsSpy.touched.some((entry) => /^(watch|watchFile) /.test(entry)), 'A demonstração abriu um watcher de arquivos.');

  // Ajuda: o cartão da demonstração (a comparação fixa saiu do menu).
  await navigate(contents, 'Ajuda e diagnóstico');
  await waitFor(contents, "Boolean(document.querySelector('#demo-help-title'))", 'cartão da Ajuda');
  await assertDemoSeal(contents, 'Ajuda');

  // Ctrl+R / reload do renderer mantém a demonstração e o selo.
  contents.reload();
  await waitFor(contents, SHELL_READY, 'TrainerApp após recarregar em demonstração');
  await assertDemoSeal(contents, 'depois do reload');
  check(
    !/A fonte de dados foi trocada/.test(await evaluate(contents, 'document.body.innerText')),
    'O reload na demonstração exibiu "A fonte de dados foi trocada".',
  );
  console.log('PASS auto-refresh sem watcher, Ajuda e reload mantendo a demonstração');

  await clickButton(contents, 'Sair da demonstração');
  await waitFor(contents, `!(${demoSealVisible})`, 'selo removido ao sair da demonstração');
  const afterExit = await evaluate(contents, 'document.body.innerText');
  check(!/Sair da demonstração/.test(afterExit), 'O botão "Sair da demonstração" continuou depois de sair.');
  check(
    await evaluate(contents, `[...document.querySelectorAll('header button')].some(b => /Atualizar do save/.test(b.textContent))`),
    'Ao sair, o cabeçalho não voltou ao estado de leitura do save.',
  );
  // Limite: no modo de teste a leitura de volta ao save é a fixture (o cap "—" de um save ausente não é reproduzível aqui) e o level cap
  // digitado em exercícios anteriores persiste; o que se prova é que a demonstração não deixou estado seu no cabeçalho nem na leitura.
  await navigate(contents, 'Guia');
  await waitFor(contents, `!(${demoSealVisible})`, 'Guia sem selo depois de sair da demonstração');
  const afterExitSnapshot = await evaluate(contents, 'window.cobblemonCompanion.readPlayerSnapshot()');
  check(
    afterExitSnapshot.demo !== true && afterExitSnapshot.worldName === 'synthetic-trainer-ui',
    'Depois de sair, a leitura continuou na demonstração.',
  );
  console.log('PASS "Sair da demonstração" remove o selo e devolve a leitura ao save');

  fsSpy.active = false;
  check(
    fsSpy.violations.length === 0,
    `A demonstração tocou o sistema de arquivos fora do permitido: ${fsSpy.violations.slice(0, 5).join(' | ')}`,
  );
  console.log(
    `PASS demonstração sem tocar config/save: ${fsSpy.touched.length} acessos de fs, todos em data/, dist/renderer/, node_modules/ ou perfil de teste`,
  );
}

async function exerciseRealDamage(contents) {
  await navigate(contents, 'Equipe');
  await waitFor(contents, 'Boolean(document.querySelector(\'[data-testid="collection"]\'))', 'retorno à equipe após demonstração');
  const collectionSelectedUuid = await evaluate(
    contents,
    "document.querySelector('[data-testid=collection] [data-individual-id][aria-selected=true]')?.dataset.individualId || null",
  );
  check(collectionSelectedUuid, 'A navegação da demo removeu a seleção da equipe.');
  await navigate(contents, 'Ajuda e diagnóstico');
  await waitFor(contents, "Boolean(document.querySelector('#help-title'))", 'navegação independente da seleção');
  await navigate(contents, 'Equipe');
  const selectedAfterDemo = await evaluate(
    contents,
    "document.querySelector('[data-testid=collection] [data-individual-id][aria-selected=true]')?.dataset.individualId || null",
  );
  check(selectedAfterDemo === collectionSelectedUuid, 'A navegação alterou o indivíduo capturado selecionado.');

  const window = BrowserWindow.getAllWindows()[0];
  window.setContentSize(1186, 852);
  await waitFor(contents, 'window.innerWidth === 1186', 'viewport reportado de 1186px');
  await navigate(contents, 'Dano');
  await waitFor(contents, "Boolean(document.querySelector('.real-damage-planner'))", 'rota de cálculo real');
  await waitFor(contents, "Boolean(document.querySelector('.real-damage-form'))", 'formulário real de dano');
  const initialGate = await evaluate(
    contents,
    `(() => {
    const submit = [...document.querySelectorAll('.real-damage-planner button')]
      .find(button => button.textContent.trim() === 'Calcular o dano');
    const checks = [...document.querySelectorAll('.real-confirmations input[type="checkbox"]')];
    return Boolean(submit?.disabled && checks.length === 5 && checks.every(check => !check.checked));
  })()`,
  );
  check(initialGate, 'O cálculo real não começou bloqueado pelas cinco confirmações acessíveis.');
  const itemCopy = await evaluate(
    contents,
    `(() => ({
    matchup: document.querySelector('.real-damage-planner')?.innerText || '',
    checklist: document.querySelector('.real-confirmations')?.innerText || '',
  }))()`,
  );
  check(
    itemCopy.matchup.includes('Item não registrado no save') && !itemCopy.matchup.includes('Item: nenhum'),
    'O planejador não disse que o item não está registrado no save (heldItem null).',
  );
  check(
    /nem item/.test(itemCopy.checklist) && /Confirme que ele não segura nenhum item/.test(itemCopy.checklist),
    'O checklist não exige confirmar a ausência de item quando heldItem é null.',
  );

  await chooseComboBox(contents, 'Pokémon', 'Abra');
  const abraArtwork = await evaluate(
    contents,
    `(() => {
    const figure = [...document.querySelectorAll('.real-damage-planner figure[data-artwork]')].find(node => node.querySelector('[data-tooltip="Abra"]'));
    return {
      source: figure?.dataset.artwork || null,
      label: figure?.querySelector('[role="img"]')?.getAttribute('aria-label') || null,
      name: figure?.querySelector('[data-tooltip="Abra"]')?.innerText.trim() || null,
    };
  })()`,
  );
  check(
    abraArtwork.source === 'none' && abraArtwork.label === 'Imagem indisponível' && abraArtwork.name === 'Abra',
    'Espécie sem arte nenhuma deve mostrar o placeholder com o próprio nome.',
  );
  await setLabeledInput(contents, 'Nível', '50');
  await chooseSelect(contents, 'Natureza', 'Modest');
  await openDamageManual(contents);
  const trainingClicked = await evaluate(
    contents,
    `(() => {
    const option = [...document.querySelectorAll('.real-damage-planner label')]
      .find(node => node.textContent.trim() === 'Perfeito');
    if (!option) return false;
    option.click();
    return true;
  })()`,
  );
  check(trainingClicked, 'A opção Perfeito do treino do alvo não foi encontrada.');
  await delay(120);
  const trained = await evaluate(
    contents,
    `(() => {
    const fieldsets = [...document.querySelectorAll('.real-damage-planner fieldset')];
    const group = (prefix) => fieldsets.find(node => (node.querySelector('legend')?.textContent || '').trim().startsWith(prefix));
    const ivGroup = group('Potencial');
    const evGroup = group('Pontos de treino');
    return {
      ivs: ivGroup ? [...ivGroup.querySelectorAll('input')].map(input => input.value) : [],
      evs: evGroup ? [...evGroup.querySelectorAll('input')].map(input => input.value) : [],
    };
  })()`,
  );
  check(
    trained.ivs.length === 6 && trained.ivs.every((value) => value === '31') && trained.evs.every((value) => value === '0'),
    'Treino dele "Perfeito" não preencheu 31 de IV e 0 de EV.',
  );
  await chooseSelect(contents, 'Habilidade', 'Synchronize');
  const stats = ['HP', 'Ataque', 'Defesa', 'Ataque especial', 'Defesa especial', 'Velocidade'];
  for (const label of stats) {
    await setLabeledInput(contents, label, '31', 'Potencial · 0–31');
    await setLabeledInput(contents, label, '0', 'Pontos de treino · 0–252, soma até 510');
  }
  await clickButton(contents, 'Ajustar à mão');
  await delay(80);
  const stillBlocked = await evaluate(
    contents,
    `([...document.querySelectorAll('.real-damage-planner button')]
    .find(button => button.textContent.trim() === 'Calcular o dano'))?.disabled === true`,
  );
  check(stillBlocked, 'A confirmação incompleta habilitou o cálculo real.');
  const confirmationChecks = await evaluate(
    contents,
    `[...document.querySelectorAll('.real-confirmations input[type="checkbox"]')]
    .map(check => check.checked)`,
  );
  check(
    confirmationChecks.length === 5 && confirmationChecks.every((value) => value === false),
    'O formulário não apresentou as cinco confirmações inicialmente desmarcadas.',
  );
  for (let index = 0; index < 5; index += 1) {
    await evaluate(contents, `document.querySelectorAll('.real-confirmations input[type="checkbox"]')[${index}].click()`);
    if (index === 0) {
      await waitFor(
        contents,
        `(() => {
        const planner = document.querySelector('.real-damage-planner');
        const form = document.querySelector('.real-damage-form');
        const rect = form?.getBoundingClientRect();
        return Boolean(planner && form && form.innerText.trim()
          && rect && rect.width > 0 && rect.height > 0
          && rect.bottom > 0 && rect.top < window.innerHeight
          && document.querySelector('.real-confirmations input[type="checkbox"]')?.checked);
      })()`,
        'formulário visível após marcar a primeira confirmação',
      );
      await capture(window, screenshotPaths.damageDefaultViewport, '.real-damage-planner');
    }
  }
  await waitFor(
    contents,
    `([...document.querySelectorAll('.real-damage-planner button')]
    .find(button => button.textContent.trim() === 'Calcular o dano'))?.disabled === false`,
    'confirmações completas',
  );
  await clickButton(contents, 'Calcular o dano');
  await waitFor(
    contents,
    "Boolean(document.querySelector('.real-damage-result') || document.querySelector('.real-damage-error'))",
    'resposta do cálculo com snapshot sintético',
  );
  await clickButton(contents, 'Como calculamos');
  await waitFor(
    contents,
    `document.querySelector('.real-damage-limits')?.innerText.includes('estimativa de 1 contra 1')`,
    'limites do cálculo no Dano',
  );
  const calculation = await evaluate(
    contents,
    `(() => ({
    ranges: [...document.querySelectorAll('.real-damage-ranges strong')].map(node => node.textContent.trim()),
    limits: document.querySelector('.real-damage-limits')?.innerText || '',
    text: document.querySelector('.real-damage-planner')?.innerText || '',
    error: document.querySelector('.real-damage-error')?.textContent.trim() || null,
  }))()`,
  );
  check(
    !calculation.error &&
      calculation.ranges.length >= 2 &&
      calculation.ranges.every((value) => /\d+–\d+%\s*do HP/.test(value)) &&
      /estimativa de 1 contra 1/.test(calculation.limits) &&
      !/[a-f0-9]{64}/.test(calculation.text) &&
      !/SHA-256|Digest|Rastreabilidade/i.test(calculation.text),
    'O cálculo real sintético não apresentou os danos em % nem os limites sem hash.',
  );
  await capture(BrowserWindow.getAllWindows()[0], screenshotPaths.gardevoirDamage, '.real-damage-result');
  console.log('PASS cálculo real Gardevoir via snapshot sintético e screenshot em diagnostics');

  for (const [width, height, shot] of [
    [1280, 680, screenshotPaths.damage1280],
    [1568, 742, screenshotPaths.damage1568],
  ]) {
    window.setContentSize(width, height);
    await waitFor(contents, `window.innerWidth === ${width}`, `viewport ${width}px na rota Dano`);
    await delay(120);
    const fit = await evaluate(
      contents,
      `(() => {
      const root = document.documentElement;
      const planner = document.querySelector('.real-damage-planner');
      const form = document.querySelector('.real-damage-form');
      const panels = [...(form?.children ?? [])].map((node) => ({
        scrollHeight: node.scrollHeight,
        clientHeight: node.clientHeight,
      }));
      return {
        rootOverflow: root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight + 1,
        plannerOverflow: !planner || planner.scrollHeight > planner.clientHeight + 1,
        formOverflow: !form || form.scrollHeight > form.clientHeight + 1,
        panels,
      };
    })()`,
    );
    check(!fit.rootOverflow, `A rota Dano gerou rolagem na página em ${width}×${height}.`);
    check(!fit.plannerOverflow, `A tela de Dano transbordou em ${width}×${height}.`);
    check(!fit.formOverflow, `O formulário de Dano transbordou em ${width}×${height}.`);
    for (const panel of fit.panels) {
      check(
        panel.scrollHeight <= panel.clientHeight + 1,
        `Uma coluna do Dano transbordou em ${width}×${height} (${panel.scrollHeight} > ${panel.clientHeight}).`,
      );
    }
    await capture(window, shot, '.real-damage-planner');
  }
  console.log('PASS Dano sem rolagem em 1280×680 e 1568×742');

  window.setContentSize(800, 1000);
  await waitFor(contents, 'window.innerWidth === 800', 'viewport compacto de 800px na rota Dano');
  const compact = await evaluate(
    contents,
    `(() => {
    const root = document.documentElement;
    const battle = document.querySelector('[aria-label="Painel de batalha"]');
    const inputs = document.querySelector('.real-damage-inputs');
    return {
      overflow: root.scrollWidth > root.clientWidth,
      battleFirst: Boolean(battle && inputs
        && battle.getBoundingClientRect().top < inputs.getBoundingClientRect().top),
    };
  })()`,
  );
  check(!compact.overflow, 'A rota Dano em 800px gerou rolagem horizontal.');
  check(compact.battleFirst, 'No layout compacto o painel de batalha deve vir antes das entradas.');
  await capture(window, screenshotPaths.damageCompact, '.real-damage-planner');
  console.log('PASS rota Dano em 800px: painel de batalha antes das entradas, sem overflow horizontal');
  window.setContentSize(1440, 1000);
  contents.setZoomFactor(1);
  await waitFor(contents, 'window.innerWidth === 1440', 'retorno ao viewport padrão do harness');
}

async function exerciseRefreshInvalidation(window, snapshot) {
  const contents = window.webContents;
  const partyIndividual = snapshot.individuals.find((individual) => individual.location.container === 'party');
  check(Boolean(partyIndividual), 'A fixture não tem seleção inicial na equipe.');
  check(
    await evaluate(contents, "Boolean(document.querySelector('.real-damage-result'))"),
    'O cenário de refresh não começou com um resultado de dano ativo.',
  );
  await clickButton(contents, 'Voltar à equipe');
  await waitFor(contents, 'Boolean(document.querySelector(\'[data-testid="collection"]\'))', 'retorno da rota de dano');
  await clickTab(contents, 'Golpes');
  // O snapshot simulado e a recarga anteriores invalidaram o plano de troca: monta a prévia de novo.
  await pickOption(contents, 'Slot equipado para a prévia', 'Slot 1 · Tackle');
  await pickOption(contents, 'Golpe aprendido para a proposta', 'Seed Bomb');
  check(
    await evaluate(contents, 'Boolean(document.querySelector(\'[aria-label="Prévia da troca planejada"]\'))'),
    'O cenário de refresh não começou com uma prévia de troca ativa.',
  );
  await navigate(contents, 'Ajuda e diagnóstico');
  await waitFor(contents, "Boolean(document.querySelector('#help-title'))", 'navegação sem afetar a captura');
  await navigate(contents, 'Equipe');
  await waitFor(contents, 'Boolean(document.querySelector(\'[data-testid="refresh-snapshot"]\'))', 'ação de refresh');
  await clickButton(contents, 'Atualizar do save');
  await waitFor(
    contents,
    'Boolean(document.querySelector(\'[data-testid="collection"] [data-individual-id]\'))',
    'snapshot sintético atualizado',
  );
  await selectIndividual(contents, partyIndividual.uuid);
  await clickTab(contents, 'Golpes');
  check(
    !(await evaluate(contents, 'Boolean(document.querySelector(\'[aria-label="Prévia da troca planejada"]\'))')),
    'O refresh preservou a prévia de troca anterior.',
  );
  await navigate(contents, 'Dano');
  await waitFor(contents, "Boolean(document.querySelector('.real-damage-planner'))", 'planner após refresh');
  check(
    !(await evaluate(contents, "Boolean(document.querySelector('.real-damage-result'))")),
    'O refresh preservou um resultado de cálculo real anterior.',
  );
  console.log('PASS refresh invalida prévia e resultado de dano');
}

async function exerciseResponsiveLayout(window, snapshot) {
  const contents = window.webContents;
  const damageIndividual = snapshot.individuals.find(
    (individual) =>
      individual.equippedMovesKnown &&
      individual.learnedMovesKnown &&
      individual.equippedMoves.length > 0 &&
      individual.learnedMoves.length > 0,
  );
  check(damageIndividual, 'A fixture não oferece uma ficha elegível para revisão responsiva.');
  window.setContentSize(1440, 1000);
  contents.setZoomFactor(1);
  await waitFor(contents, 'window.innerWidth === 1440', 'retorno ao viewport desktop');
  await navigate(contents, 'Equipe');
  await waitFor(contents, 'Boolean(document.querySelector(\'[data-testid="collection"]\'))', 'coleção para revisão responsiva');
  await selectIndividual(contents, damageIndividual.uuid);
  await clickTab(contents, 'Golpes');
  await pickOption(contents, 'Slot equipado para a prévia', 'Slot 1 · Tackle');
  await pickOption(contents, 'Golpe aprendido para a proposta', 'Seed Bomb');
  await waitFor(contents, 'Boolean(document.querySelector(\'[aria-label="Prévia da troca planejada"]\'))', 'prévia responsiva');

  const trainerLayouts = [
    {label: '1440px', width: 1440, zoom: 1, screenshot: screenshotPaths.team1440},
    {label: '1200px', width: 1200, zoom: 1, screenshot: screenshotPaths.team1200},
    {
      label: '800px',
      width: 800,
      zoom: 1,
      screenshot: screenshotPaths.team800,
      collectionScreenshot: screenshotPaths.collection800,
    },
    {
      label: '200% zoom',
      width: 1440,
      zoom: 2,
      screenshot: screenshotPaths.team200Percent,
      collectionScreenshot: screenshotPaths.collection200Percent,
    },
  ];
  for (const layout of trainerLayouts) {
    window.setContentSize(layout.width, 1000);
    contents.setZoomFactor(layout.zoom);
    const expectedWidth = Math.round(layout.width / layout.zoom);
    const expectedWide = expectedWidth >= 1100;
    await waitFor(
      contents,
      `window.innerWidth === ${expectedWidth}
      && document.querySelector('[data-wide]')?.getAttribute('data-wide') === '${expectedWide}'`,
      `layout compacto ou amplo ${layout.label}`,
    );
    const geometry = await evaluate(
      contents,
      `(() => {
      const root = document.documentElement;
      const grid = document.querySelector('[data-wide]');
      const collection = document.querySelector('[data-testid="collection"]');
      const detail = document.querySelector('[data-testid="individual-details"]');
      const preview = document.querySelector('[aria-label="Prévia da troca planejada"]');
      const selected = [...document.querySelectorAll('[data-individual-id]')]
        .find(item => item.dataset.individualId === ${JSON.stringify(damageIndividual.uuid)});
      return {
        viewportWidth: window.innerWidth,
        clientWidth: root.clientWidth,
        documentWidth: root.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        wide: grid?.dataset.wide === 'true',
        panel: grid?.dataset.panel ?? null,
        collectionVisible: Boolean(collection?.getClientRects().length),
        detailVisible: Boolean(detail?.getClientRects().length),
        previewVisible: Boolean(preview?.getClientRects().length),
        selected: selected?.getAttribute('aria-selected') === 'true',
        activeTeam: [...document.querySelectorAll('nav[aria-label="Vistas"] button')]
          .some(button => button.textContent.trim() === 'Equipe'
            && button.getAttribute('aria-current') === 'page'),
      };
    })()`,
    );
    check(
      geometry.viewportWidth === expectedWidth &&
        geometry.documentWidth <= geometry.clientWidth &&
        geometry.bodyWidth <= geometry.viewportWidth &&
        geometry.wide === expectedWide &&
        geometry.collectionVisible === expectedWide &&
        geometry.detailVisible &&
        geometry.previewVisible &&
        geometry.selected &&
        geometry.activeTeam &&
        (expectedWide || geometry.panel === 'detail'),
      `A ficha da equipe excedeu o viewport ou perdeu a troca planejada em ${layout.label}.`,
    );
    await capture(window, layout.screenshot, '[data-testid="individual-details"]');

    if (!expectedWide) {
      await clickButton(contents, 'Voltar à equipe');
      await waitFor(
        contents,
        `(() => {
        const grid = document.querySelector('[data-wide]');
        const collection = document.querySelector('[data-testid="collection"]');
        const detail = document.querySelector('[data-testid="individual-details"]');
        return grid?.dataset.panel === 'collection'
          && Boolean(collection?.getClientRects().length)
          && (!detail || detail.getClientRects().length === 0);
      })()`,
        `coleção compacta ${layout.label}`,
      );
      const collectionGeometry = await evaluate(
        contents,
        `(() => ({
        clientWidth: document.documentElement.clientWidth,
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        panel: document.querySelector('[data-wide]')?.dataset.panel ?? null,
        collectionVisible: Boolean(document.querySelector('[data-testid="collection"]')?.getClientRects().length),
        detailVisible: Boolean(document.querySelector('[data-testid="individual-details"]')?.getClientRects().length),
      }))()`,
      );
      check(
        collectionGeometry.panel === 'collection' &&
          collectionGeometry.collectionVisible &&
          !collectionGeometry.detailVisible &&
          collectionGeometry.documentWidth <= collectionGeometry.clientWidth &&
          collectionGeometry.bodyWidth <= expectedWidth,
        `A coleção compacta excedeu o viewport em ${layout.label}.`,
      );
      await capture(window, layout.collectionScreenshot, '[data-testid="collection"] h2');
      await selectIndividual(contents, damageIndividual.uuid);
      await clickTab(contents, 'Golpes');
      await waitFor(
        contents,
        'Boolean(document.querySelector(\'[aria-label="Prévia da troca planejada"]\'))',
        `retorno à ficha compacta ${layout.label}`,
      );
    }
    console.log(`PASS equipe ${layout.label}: ficha e estado ${expectedWide ? 'amplo' : 'compacto'} sem overflow`);
  }
}

function safeErrorText(error) {
  return String(error?.message || 'falha inesperada')
    .replace(/[A-Z]:\\[^\s)]+/gi, '[caminho local]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, '[uuid sintético]')
    .replace(/\b[0-9a-f]{64}\b/gi, '[hash sintético]');
}

async function exerciseErrorScreen(window) {
  const contents = window.webContents;
  const synthetic = 'Falha sintética em D:\\Dev\\segredo\\config.json do jogador 123e4567-e89b-12d3-a456-426614174000';
  await evaluate(contents, `window.dispatchEvent(new ErrorEvent('error', {error: new Error(${JSON.stringify(synthetic)})}))`);
  await waitFor(contents, 'Boolean(document.querySelector(\'[data-testid="app-error"]\'))', 'tela de erro diagnóstica');
  const shown = await evaluate(
    contents,
    `(() => ({
    role: document.querySelector('[data-testid="app-error"]')?.getAttribute('role'),
    report: document.querySelector('[data-testid="app-error"] textarea')?.value || '',
    appShellGone: !document.querySelector('nav[aria-label="Vistas"]'),
  }))()`,
  );
  check(
    shown.role === 'alert' && shown.appShellGone && shown.report.includes('Falha sintética'),
    'A tela de erro não substituiu a interface com o diagnóstico.',
  );
  check(!/segredo|Dev|123e4567/.test(shown.report), 'O diagnóstico exibido vazou caminho local ou UUID.');
  await waitFor(
    contents,
    "getComputedStyle(document.querySelector('[data-testid=\"app-error\"]')).opacity === '1'",
    'fim da animação da tela de erro',
  );
  await capture(window, screenshotPaths.errorScreen, '[data-testid="app-error"] h1');
  console.log('PASS tela de erro diagnóstica sanitizada e screenshot em diagnostics');
}

const SHELL_READY = 'Boolean(document.querySelector(\'nav[aria-label="Vistas"]\') && window.cobblemonCompanion?.readPlayerSnapshot)';

async function exerciseUnhandledRejection(window) {
  const contents = window.webContents;
  contents.reload();
  await waitFor(contents, SHELL_READY, 'TrainerApp após recarregar');
  await evaluate(contents, "setTimeout(() => Promise.reject(new Error('Rejeição sintética em D:\\\\Dev\\\\x')), 0)");
  await waitFor(contents, 'Boolean(document.querySelector(\'[data-testid="app-error"]\'))', 'tela de erro para rejeição não tratada');
  const report = await evaluate(contents, "document.querySelector('[data-testid=\"app-error\"] textarea')?.value || ''");
  check(report.includes('Rejeição sintética') && !/Dev/.test(report), 'A rejeição não tratada não gerou diagnóstico sanitizado.');
  console.log('PASS rejeição não tratada vira tela de erro sanitizada');
}

async function exerciseRendererCrash(window) {
  const contents = window.webContents;
  contents.reload();
  await waitFor(contents, SHELL_READY, 'TrainerApp antes da queda');
  const logPath = path.join(profileDirectory, 'diagnostics.log');
  contents.forcefullyCrashRenderer();
  const deadline = Date.now() + 5000;
  let logged = false;
  while (Date.now() < deadline && !logged) {
    logged = fs.existsSync(logPath) && /render-process-gone reason=(crashed|killed)/.test(fs.readFileSync(logPath, 'utf8'));
    if (!logged) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  check(logged, 'A queda do renderer não foi registrada em diagnostics.log.');
  contents.reload();
  await waitFor(contents, SHELL_READY, 'TrainerApp após a queda');
  console.log('PASS queda do renderer registrada em diagnostics.log');
}

async function exerciseDetailContainment(window, snapshot) {
  const contents = window.webContents;
  const member = snapshot.individuals.find((individual) => individual.location.container === 'party');
  check(member, 'A fixture não tem indivíduo na equipe para a contenção da ficha.');
  window.setContentSize(1186, 852);
  await waitFor(contents, 'window.innerWidth === 1186', 'viewport 1186×852 para contenção da ficha');
  await navigate(contents, 'Equipe');
  await selectIndividual(contents, member.uuid);
  await clickTab(contents, 'Golpes');
  const box = await evaluate(
    contents,
    `(() => {
    const aside = document.querySelector('[data-testid="individual-details"]');
    return {scroll: aside.scrollHeight, client: aside.clientHeight};
  })()`,
  );
  check(box.scroll <= box.client + 1, 'A ficha do indivíduo transbordou a própria borda.');
  window.setContentSize(1440, 1000);
  await waitFor(contents, 'window.innerWidth === 1440', 'retorno ao viewport desktop');
  console.log('PASS ficha do indivíduo contém a lista de golpes em 1186×852');
}

async function setViewport(window, width, height, description) {
  const contents = window.webContents;
  window.setContentSize(width, height);
  try {
    await waitFor(contents, `window.innerWidth === ${width}`, description);
  } catch (error) {
    const inner = await evaluate(contents, '({width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio})');
    const display = require('electron').screen.getDisplayMatching(window.getBounds());
    throw new Error(
      `${error.message} Observado: ${JSON.stringify({
        inner,
        contentSize: window.getContentSize(),
        bounds: window.getBounds(),
        maximized: window.isMaximized(),
        workArea: display.workArea,
        scaleFactor: display.scaleFactor,
      })}.`,
    );
  }
}

async function exerciseShellScrollLock(window, snapshot) {
  const contents = window.webContents;
  const member = snapshot.individuals.find((individual) => individual.location.container === 'party');
  check(member, 'A fixture não tem indivíduo na equipe para o teste de rolagem da casca.');
  await setViewport(window, 1568, 839, 'viewport 1568×839 para a casca');
  await navigate(contents, 'Equipe');
  await selectIndividual(contents, member.uuid);
  await clickTab(contents, 'Golpes');
  const geometry = await evaluate(
    contents,
    `(() => ({
    doc: document.scrollingElement.scrollTop,
    main: document.querySelector('main').scrollTop,
    shellTop: document.querySelector('aside[aria-label="Navegação principal"]').getBoundingClientRect().top,
    collectionTop: document.querySelector('[data-testid="collection"]').getBoundingClientRect().top,
    mainTop: document.querySelector('main').getBoundingClientRect().top,
  }))()`,
  );
  check(
    geometry.doc === 0 && geometry.main === 0 && geometry.shellTop === 0 && geometry.collectionTop >= geometry.mainTop - 1,
    'A casca rolou e escondeu a coleção em 1568×839.',
  );
  await setViewport(window, 1440, 1000, 'retorno ao viewport desktop');
  console.log('PASS casca fixa sem rolagem fantasma em 1568×839');
}

async function exerciseSnapshotChanged(contents) {
  const received = () =>
    evaluate(
      contents,
      `(async () => {
    const api = window.cobblemonCompanion;
    const seen = [];
    const unsubscribe = api.onSnapshotChanged((snapshot) => seen.push(snapshot.sources[0].sha256));
    const on = await api.test.simulateSnapshotChange();
    await api.setAutoRefresh(false);
    const off = await api.test.simulateSnapshotChange();
    await api.setAutoRefresh(true);
    unsubscribe();
    const afterUnsubscribe = await api.test.simulateSnapshotChange();
    await new Promise((resolve) => setTimeout(resolve, 100));
    return {seen, on, off, afterUnsubscribe};
  })()`,
    );
  const result = await received();
  check(
    result.on.sent === true && result.off.sent === false && result.afterUnsubscribe.sent === true,
    'O auto-refresh não ligou e desligou o aviso de mudança do save.',
  );
  check(
    result.seen.length === 1 && result.seen[0] === 'c'.repeat(64),
    'O renderer não recebeu exatamente um snapshot-changed enquanto inscrito e com auto-refresh ligado.',
  );
  console.log('PASS aviso snapshot-changed respeita inscrição e auto-refresh');
}
async function exerciseProgressChanged(contents) {
  const result = await evaluate(
    contents,
    `(async () => {
    const api = window.cobblemonCompanion;
    const progressEvents = [];
    const snapshotEvents = [];
    const offProgress = api.onProgressChanged((progress) => progressEvents.push(progress));
    const offSnapshot = api.onSnapshotChanged((snapshot) => snapshotEvents.push(snapshot));
    const on = await api.test.simulateProgressChange();
    await api.setAutoRefresh(false);
    const off = await api.test.simulateProgressChange();
    await api.setAutoRefresh(true);
    offProgress();
    offSnapshot();
    await new Promise((resolve) => setTimeout(resolve, 100));
    return {progressEvents, snapshotEvents, on, off};
  })()`,
  );
  check(result.on.sent === true && result.off.sent === false, 'O aviso de progresso não respeitou o auto-refresh.');
  check(
    result.progressEvents.length === 1 &&
      result.progressEvents[0].defeated.includes('rctmod:leader_brock_019e') &&
      result.progressEvents[0].levelCap === 21 &&
      result.snapshotEvents.length === 0,
    'A mudança de progresso não foi notificada no canal separado do snapshot.',
  );
  console.log('PASS aviso progress-changed separado do snapshot');
}

async function exerciseGuideContract(contents) {
  const result = await evaluate(
    contents,
    `(async () => {
    const api = window.cobblemonCompanion;
    const snapshot = await api.readPlayerSnapshot();
    const trainers = await api.listGuideTrainers();
    const nextGoal = await api.guideNextGoal();
    const progress = await api.readGuideProgress();
    const sources = snapshot.sources.map(({kind, sha256}) => ({kind, sha256}));
    const guide = await api.buildGuide({sources, goal: {kind: 'trainer', trainerId: trainers[0].id}});
    // Rejeição intencional (loga no main): fontes que não correspondem ao snapshot atual devem ser recusadas.
    const capped = await api.buildGuide({sources, goal: {kind: 'trainer', trainerId: trainers[0].id}, levelCap: 1});
    const uncapped = await api.buildGuide({sources, goal: {kind: 'trainer', trainerId: trainers[0].id}, levelCap: null});
    const stale = await api.buildGuide({sources: [], goal: {kind: 'pve'}}).then(() => 'built', (error) => error.message);
    const member = guide.team[0];
    const battlePlan = await api.buildBattlePlan({sources, trainerId: trainers[0].id, team: [{uuid: member.uuid, moveIds: member.moves.map((move) => move.id), itemId: member.item.id}]});
    // Rejeição intencional (loga no main): pedido de plano com fontes e time vazios deve ser recusado.
    const stalePlan = await api.buildBattlePlan({sources: [], trainerId: trainers[0].id, team: []}).then(() => 'built', (error) => error.message);
    const evolution = await api.buildEvolutionPlan({sources, team: [{uuid: member.uuid, usefulMoveIds: member.moves.map((move) => move.id)}], levelCap: null});
    // Rejeição intencional (loga "request.team precisa ter de 1 a 6 membros" no main): pedido de evoluções inválido.
    const staleEvolution = await api.buildEvolutionPlan({sources: [], team: [], levelCap: null}).then(() => 'built', (error) => error.message);
    const pikaStar = (await api.readGuideProgress()).pikaStar;
    const capture = await api.buildCapturePlan({sources, goal: {kind: 'trainer', trainerId: trainers[0].id}, levelCap: null, pikaStar});
    const staleCapture = await api.buildCapturePlan({sources: [], goal: {kind: 'pve'}, levelCap: null, pikaStar}).then(() => 'built', (error) => error.message);
    const invalidCapture = await api.buildCapturePlan({sources, goal: {kind: 'trainer', trainerId: trainers[0].id}, levelCap: null, pikaStar: {...pikaStar, kanto: 'unknown'}}).then(() => 'built', (error) => error.message);
    const training = await api.buildTrainingPlan({sources, team: [{uuid: member.uuid, usefulMoveIds: []}], levelCap: 21, capOrigin: 'informado'});
    const noCap = await api.buildTrainingPlan({sources, team: [{uuid: member.uuid, usefulMoveIds: []}], levelCap: null, capOrigin: 'desconhecida'});
    const staleTraining = await api.buildTrainingPlan({sources: [], team: [], levelCap: null, capOrigin: 'desconhecida'}).then(() => 'built', (error) => error.message);
    return {trainers, nextGoal, progress, guide, capped, uncapped, stale, battlePlan, stalePlan, evolution, staleEvolution, capture, staleCapture, invalidCapture, training, noCap, staleTraining};
  })()`,
  );
  check(
    result.trainers.length === 2 && result.trainers[0].format === 'singles',
    'A lista de treinadores sintética não tem 2 treinadores singles.',
  );
  check(
    result.nextGoal.trainerId === result.trainers[0].id &&
      result.nextGoal.basis === 'progresso' &&
      result.nextGoal.stage?.variants.length === 1,
    'O próximo objetivo sintético não veio da campanha de progresso.',
  );
  check(
    result.progress.currentSeries === 'radicalred' &&
      result.progress.levelCap === 15 &&
      result.progress.pikaStar.kanto === false &&
      result.progress.pikaStar.paldea === false &&
      result.progress.victoryCounts !== null,
    'A bridge não expôs o progresso sintético com o level cap derivado.',
  );
  const card = result.guide.team[0];
  check(card && card.reason.length > 0 && card.item.status === 'obter', 'O guia sintético não trouxe um card com reason e item a obter.');
  check(
    result.guide.team.length <= 6 && result.guide.team.every((member) => member.moves.length <= 4),
    'O guia sintético passou de 6 membros ou 4 golpes.',
  );
  const plan = result.battlePlan;
  check(
    plan.status === 'plano' && plan.entries.length === 2 && plan.entries[0].responder && plan.entries[1].status === 'bloqueado',
    'O plano sintético não trouxe um confronto planejado e um bloqueado.',
  );
  check(
    plan.entries[0].heldItemAlternatives.length === 2 && plan.assumptions.length > 0,
    'O plano sintético perdeu as alternativas de item ou as hipóteses.',
  );
  const evolved = result.evolution.members;
  check(
    result.evolution.levelCap === null && evolved.some((member) => member.status === 'evolui' && member.options[0].withinCap === null),
    'O plano de evoluções sintético não deixou o alcance não verificado sem level cap.',
  );
  check(
    evolved.some((member) => member.status === 'bloqueado' && member.blockedReason),
    'O plano de evoluções sintético não bloqueou a forma regional com motivo.',
  );
  const suggestions = [...result.capture.growing, ...result.capture.ready];
  check(
    suggestions.length > 0 &&
      suggestions.every((suggestion) => suggestion.total === result.capture.opponents.length && suggestion.replaces.uuid.length > 0),
    'O plano de capturas sintético não trouxe sugestões com total e substituição.',
  );
  check(
    suggestions.some((suggestion) => suggestion.stages.length > 0) && suggestions.some((suggestion) => suggestion.stages.length === 0),
    'O plano sintético não separou quem cresce de quem já chega pronto.',
  );
  const trained = result.training.members[0];
  check(
    trained.levelCap === 21 && trained.targetLevel === trained.level,
    'O treino sintético não respeitou o cap conhecido quando o membro já estava acima dele.',
  );
  check(
    trained.evs.sources.length > 0 && trained.evs.stats?.spa.max > trained.evs.stats?.spa.now,
    'A fixture de treino não trouxe fontes de EV nem o atributo real com 252.',
  );
  check(
    result.noCap.members[0].targetLevel === null && result.noCap.members[0].targetNote === 'cap não determinado',
    'O plano de treino sem cap calculou um nível-alvo.',
  );
  check(result.staleTraining !== 'built', 'O plano de treino aceitou um pedido inválido.');
  check(result.staleCapture !== 'built', 'O plano de capturas aceitou fontes que não correspondem ao snapshot atual.');
  check(result.invalidCapture.includes('request.pikaStar.kanto'), 'O IPC aceitou um valor Pika Star inválido.');
  check(result.staleEvolution !== 'built', 'O plano de evoluções aceitou um pedido inválido.');
  check(result.stalePlan !== 'built', 'O plano aceitou um pedido inválido.');
  check(
    result.capped.team.length === 0 && result.capped.excluded.some((entry) => entry.reason === 'acima do level cap (1)'),
    'Com o cap abaixo do nível do membro, ele precisa aparecer em excluídos (acima do level cap) e não no time.',
  );
  check(
    result.uncapped.assumptions.some((line) => line.includes('level cap não foi informado')),
    'Sem cap, o guia precisa avisar que o cap não foi considerado.',
  );
  check(result.stale !== 'built', 'O guia aceitou fontes que não correspondem ao snapshot atual.');
  console.log('PASS contrato do guia no modo sintético (treinadores, próximo objetivo, card e fontes)');
}

async function setLevelCapField(contents, value) {
  await evaluate(
    contents,
    `(() => {
    const label = [...document.querySelectorAll('label')].find(node => node.textContent.trim().startsWith('Level cap atual'));
    const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
    if (!(input instanceof HTMLInputElement)) throw new Error('Campo do level cap não encontrado.');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(String(value))});
    input.dispatchEvent(new Event('input', {bubbles: true}));
  })()`,
  );
}

/** Veredito sem texto cortado: nenhum valor some por overflow. */
async function assertMatchupOverflow(contents, label) {
  const result = await evaluate(
    contents,
    `(() => {
      const verdict = document.querySelector('[aria-label="Trainer Card"] section[aria-label="Veredito"]');
      const facts = [...(verdict?.querySelectorAll('dd') ?? [])].map(dd => ({text: dd.textContent, cut: dd.scrollWidth > dd.clientWidth + 1}));
      return {facts};
    })()`,
  );
  check(result.facts.length > 0, `O veredito não tem valores para medir (${label}).`);
  for (const fact of result.facts) check(!fact.cut, `"${fact.text}" corta texto no veredito (${label}).`);
}

/** Precisão de cada golpe na lista (span com data-tooltip="Precisão"): "—" sem dado, nunca "0%", sem texto saindo da linha. */
async function assertAccuracyLines(contents, label, expected) {
  const rows = await evaluate(
    contents,
    `(() => {
      const list = document.querySelector('[aria-label="Trainer Card"] [aria-label="Lista de golpes"]');
      return [...(list?.querySelectorAll('li') ?? [])].map(row => {
        const box = row.getBoundingClientRect();
        const name = row.innerText.split('\\n')[0].trim();
        const lines = [...row.querySelectorAll('span')]
          .filter(span => (span.dataset.tooltip || '').startsWith('Precis'))
          .map(span => ({text: span.textContent.trim(), role: span.getAttribute('role'), label: span.getAttribute('aria-label'), cut: span.getBoundingClientRect().right > box.right - 1}));
        return {name, lines};
      });
    })()`,
  );
  for (const [name, prec] of Object.entries(expected)) {
    const row = rows.find((item) => item.name.startsWith(name));
    if (!row) console.log(`[accuracy ${label}] linhas: ${JSON.stringify(rows.map((item) => item.name))}`);
    check(row, `A lista de golpes não mostrou ${name} (${label}).`);
    const shown = row.lines.map((line) => line.text);
    check(
      prec === null ? shown.length === 0 : shown.length === 1 && shown[0] === prec,
      `${name} mostrou ${JSON.stringify(shown)} em vez de ${JSON.stringify(prec)} (${label}).`,
    );
  }
  for (const row of rows) {
    for (const line of row.lines) {
      const spoken = line.text === '—' ? 'Precisão sem dado' : `Precisão ${line.text}`;
      check(
        line.role === 'img' && line.label === spoken,
        `"${line.text}" tem nome acessível ${JSON.stringify(line.label)} em vez de "${spoken}" (${label}).`,
      );
      check(line.text !== '0%', `"${line.text}" mostrou 0% sem dado (${label}).`);
      check(!line.cut, `"${line.text}" sai da linha do golpe (${label}).`);
    }
  }
}

/** Medidas da tela de golpes para o relatório de layout: coluna central, painéis da faixa inferior e textos cortados. */
async function logMatchupLayout(contents, label) {
  const layout = await evaluate(
    contents,
    `(() => {
      const column = document.querySelector('[aria-label="Trainer Card"] section[aria-label="Veredito"]').parentElement;
      const top = column.getBoundingClientRect().top;
      const sections = ['Veredito', 'Lista de golpes', 'Golpe em foco', 'A adquirir'].map(name => {
        const node = column.querySelector('section[aria-label="' + name + '"]');
        if (!node) return {name, missing: true};
        const box = node.getBoundingClientRect();
        const inner = node.querySelector(':scope > .focus, :scope > ul');
        const content = inner ? Math.round(inner.getBoundingClientRect().height) : null;
        return {name, top: Math.round(box.top - top), left: Math.round(box.left), bottom: Math.round(box.bottom - top), height: Math.round(box.height), content, width: Math.round(box.width)};
      });
      const clipped = [...column.querySelectorAll('dd, .route, .replaces, .acquireText b, .who h2')]
        .filter(node => node.scrollWidth > node.clientWidth + 1)
        .map(node => node.textContent.trim().slice(0, 40));
      const h = (node) => (node ? Math.round(node.getBoundingClientRect().height) : null);
      const parts = {
        unitPx: Math.round(parseFloat(getComputedStyle(column).getPropertyValue('--u')) || 0),
        factDd: [...column.querySelectorAll('section[aria-label="Veredito"] dl dd')].map(h),
        factDt: [...column.querySelectorAll('section[aria-label="Veredito"] dl dt')].map(h),
        art: h(column.querySelector('[class*="memberArtLarge"]')),
        who: h(column.querySelector('section[aria-label="Veredito"] h2')?.parentElement ?? null),
        rows: [...column.querySelectorAll('[aria-label="Lista de golpes"] button')].map(h),
        acquireLi: [...column.querySelectorAll('section[aria-label="A adquirir"] li')].map(h),
        focusPanel: h(column.querySelector('section[aria-label="Golpe em foco"] [class*="focus"]')),
      };
      return {
        parts,
        viewport: window.innerWidth + '×' + window.innerHeight,
        clientHeight: column.clientHeight,
        scrollHeight: column.scrollHeight,
        scrollWidth: column.scrollWidth,
        clientWidth: column.clientWidth,
        sections,
        clipped,
      };
    })()`,
  );
  console.log(`[layout ${label}] ${JSON.stringify(layout)}`);
  return layout;
}

/** Estrutura da tela: sem rolagem, nomes inteiros, selos contidos, imagens carregadas e textos sem sobreposição. */
async function assertScreenStructure(contents, screen, label) {
  await evaluate(
    contents,
    `(() => {
      for (const img of document.images) {
        if (img.complete && img.naturalWidth > 0) continue;
        const src = img.getAttribute('src');
        if (!src) continue;
        img.loading = 'eager';
        img.removeAttribute('src');
        void img.offsetWidth;
        img.setAttribute('src', src);
      }
    })()`,
  );
  await waitFor(
    contents,
    `(() => {
      const root = document.querySelector('[data-screen="${screen}"]');
      if (!root) return false;
      return [...root.querySelectorAll('img')].every((img) => {
        const rect = img.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return true;
        return img.complete && img.naturalWidth > 0;
      });
    })()`,
    `imagens da tela ${screen} (${label})`,
  );
  const result = await evaluate(
    contents,
    `(() => {
      const root = document.querySelector('[data-screen="${screen}"]');
      if (!root) return {missing: true};
      const clippedOut = (node) => {
        const rect = node.getBoundingClientRect();
        let parent = node.parentElement;
        while (parent && parent !== root.parentElement) {
          const style = getComputedStyle(parent);
          if (/(hidden|clip|auto|scroll)/.test(style.overflow + ' ' + style.overflowY + ' ' + style.overflowX)) {
            const box = parent.getBoundingClientRect();
            if (rect.bottom <= box.top || rect.top >= box.bottom || rect.right <= box.left || rect.left >= box.right) return true;
          }
          parent = parent.parentElement;
        }
        return false;
      };
      const visible = (node) => {
        if (!(node instanceof HTMLElement)) return false;
        if (!node.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})) return false;
        const rect = node.getBoundingClientRect();
        return rect.width > 1 && rect.height > 1 && getComputedStyle(node).visibility !== 'hidden' && !clippedOut(node);
      };
      const columns = [...root.querySelectorAll('[data-column]')]
        .filter(visible)
        .map((column) => {
          const last = [...column.children]
            .filter((child) => visible(child) && getComputedStyle(child).position !== 'absolute')
            .at(-1);
          const padding = Number.parseFloat(getComputedStyle(column).paddingBottom) || 0;
          return {
            name: column.dataset.column,
            scroll: column.scrollHeight - column.clientHeight,
            gap: last ? Math.round(column.getBoundingClientRect().bottom - padding - last.getBoundingClientRect().bottom) : 0,
            unit: Number.parseFloat(getComputedStyle(column).getPropertyValue('--u')) || 14,
          };
        });
      const names = [...root.querySelectorAll('[data-pokemon-name], [class*="tileName"], [class*="chipName"]')]
        .filter(visible)
        .map((node) => ({text: node.textContent.trim(), cut: node.scrollWidth > node.clientWidth + 1, scroll: node.scrollWidth, client: node.clientWidth}));
      const seals = [...root.querySelectorAll('[data-strength-ring]')]
        .filter(visible)
        .map((ring) => {
          const badge = ring.querySelector('b');
          return {ratio: badge ? badge.getBoundingClientRect().width / ring.getBoundingClientRect().width : 0};
        });
      const images = [...root.querySelectorAll('img')]
        .filter(visible)
        .map((img) => ({src: img.getAttribute('src'), broken: !img.complete || img.naturalWidth === 0}));
      const rects = [];
      for (const node of root.querySelectorAll('p, strong, b, small, dd, dt, h2, h3, h4, h5, span')) {
        if (!visible(node) || node.closest('[data-overlap="ok"]') || node.closest('figure') || node.closest('svg')) continue;
        if (![...node.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent.trim() !== '')) continue;
        rects.push({node, rect: node.getBoundingClientRect(), text: node.textContent.trim().slice(0, 40)});
      }
      const overlaps = [];
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          if (rects[i].node.contains(rects[j].node) || rects[j].node.contains(rects[i].node)) continue;
          const a = rects[i].rect;
          const b = rects[j].rect;
          const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (width > 2 && height > 2) overlaps.push({size: [Math.round(width), Math.round(height)], a: rects[i].text, b: rects[j].text});
        }
      }
      const arts = [...root.querySelectorAll('figure[data-artwork]')]
        .filter((node) => visible(node) && !node.closest('[data-overlap="ok"]'))
        .map((node) => node.getBoundingClientRect());
      for (const text of rects) {
        for (const art of arts) {
          const width = Math.min(text.rect.right, art.right) - Math.max(text.rect.left, art.left);
          const height = Math.min(text.rect.bottom, art.bottom) - Math.max(text.rect.top, art.top);
          if (width > 2 && height > 2)
            overlaps.push({size: [Math.round(width), Math.round(height)], a: text.text, b: 'arte'});
        }
      }
      const page = document.documentElement;
      return {
        missing: false,
        pageScroll: page.scrollHeight > page.clientHeight + 1,
        columns,
        names,
        seals,
        images,
        overlaps: overlaps.slice(0, 5),
        overlapCount: overlaps.length,
      };
    })()`,
  );
  check(!result.missing, `A tela ${screen} não está montada (${label}).`);
  check(!result.pageScroll, `A página da tela ${screen} rola (${label}).`);
  for (const column of result.columns) {
    check(column.scroll <= 1, `A coluna ${column.name} da tela ${screen} rola ${column.scroll}px (${label}).`);
    check(
      column.gap <= 1.5 * column.unit + 2,
      `A coluna ${column.name} da tela ${screen} termina ${column.gap}px antes do fim (${label}).`,
    );
  }
  for (const name of result.names)
    check(!name.cut, `"${name.text}" está cortado na tela ${screen}: ${name.scroll}/${name.client} (${label}).`);
  for (const seal of result.seals)
    check(seal.ratio <= 0.6, `O selo do anel ocupa ${Math.round(seal.ratio * 100)}% na tela ${screen} (${label}).`);
  for (const image of result.images) check(!image.broken, `Imagem vazia na tela ${screen}: ${image.src} (${label}).`);
  check(result.overlapCount === 0, `Textos sobrepostos na tela ${screen}: ${JSON.stringify(result.overlaps)} (${label}).`);
}

/** Coluna central da tela de golpes: sem rolagem e sem texto cortado no estado medido. */
async function assertMatchupColumnFits(contents, label) {
  const layout = await logMatchupLayout(contents, label);
  check(layout.scrollHeight <= layout.clientHeight, `A coluna central rola (${layout.scrollHeight} > ${layout.clientHeight}) em ${label}.`);
  check(layout.clipped.length === 0, `Texto cortado na tela de golpes em ${label}: ${layout.clipped.join(' | ')}.`);
  return layout;
}

/** Botão "Como calculamos" da tela de golpes: alvo de toque de pelo menos 24×24 CSS px (WCAG 2.5.8). */
async function assertCalcButtonTarget(contents, label) {
  const button = await evaluate(
    contents,
    `(() => {
      const node = [...document.querySelectorAll('[aria-label="Trainer Card"] button')]
        .find(item => item.textContent.trim() === 'Como calculamos');
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return {text: node.textContent.trim(), width: box.width, height: box.height};
    })()`,
  );
  check(button?.text.includes('Como calculamos'), `O botão "Como calculamos" não está na tela de golpes (${label}).`);
  check(
    button.width >= 24 && button.height >= 24,
    `O botão "Como calculamos" mede ${button.width.toFixed(1)}×${button.height.toFixed(1)} CSS px, abaixo de 24×24 (${label}).`,
  );
  console.log(`PASS botão Como calculamos ${label}: ${button.width.toFixed(1)}×${button.height.toFixed(1)} CSS px`);
  return button;
}

/** Tela "Golpes": cenário sintético com status, imunidade, golpe fora do catálogo, sem cálculo e rota por ovo. */
async function exerciseMatchupView(window, {setSearch, switchGuideView}) {
  const contents = window.webContents;
  const view = (selector) => `document.querySelector('[aria-label="Trainer Card"] ${selector}')`;
  const clickByLabel = (selector, labelStart) =>
    evaluate(
      contents,
      `(() => {
        const node = [...document.querySelectorAll('[aria-label="Trainer Card"] ${selector}')].find(item => (item.getAttribute('aria-label') || item.textContent).trim().startsWith(${JSON.stringify(labelStart)}));
        if (!node) throw new Error('Controle ${labelStart} não encontrado na tela de golpes.');
        node.click();
      })()`,
    );
  const text = (selector) => evaluate(contents, `${view(selector)}?.innerText || ''`);
  // Coluna central sem rolagem no padrão ao abrir.
  const checkStates = async (label) => {
    await waitFor(
      contents,
      `${view('[aria-label="Lista de golpes"]')}?.querySelectorAll('li').length > 0`,
      `lista de golpes com linhas (${label})`,
    );
    await assertMatchupColumnFits(contents, `${label} · padrão`);
    await assertCalcButtonTarget(contents, `${label} · padrão`);
    await assertAccuracyLines(contents, `${label} · padrão`, {'Shadow Ball': '100%', 'Swords Dance': null, Synthetic: null});
  };

  await setSearch('Lider de Golpes');
  await waitFor(
    contents,
    `[...document.querySelectorAll('[aria-label="Trainer Card"] button')].some(b => b.textContent.includes('Líder de Golpes'))`,
    'treinador do cenário de golpes na busca livre',
  );
  await evaluate(
    contents,
    `[...document.querySelectorAll('[aria-label="Trainer Card"] button')].find(b => b.textContent.includes('Líder de Golpes')).click()`,
  );
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Ferramentas do guia"] [role="tab"][aria-label="Golpes"]:not([aria-disabled="true"])'))`,
    'aba Golpes habilitada com o resultado do treinador',
  );
  await selectGuideTab(contents, 'Golpes');
  await waitFor(contents, `Boolean(${view('section[aria-label="Veredito"]')})`, 'tela de golpes carregada');
  // Com o Guia a partir de 1100px de largura (janela ≥ ~1400px) o Trainer Card ocupa a altura sem rolar a página.
  await setViewport(window, 1440, 800, 'viewport 1440×800 da tela de golpes');
  await delay(400);
  await assertGuideNoScroll(contents, 'na tela de golpes (1440×800)');
  await assertMatchupOverflow(contents, '1440×800');
  await checkStates('1440×800');

  // Gardevoir contra Gengar: super eficaz, imunidade, status e golpe fora do catálogo.
  const rows = await text('[aria-label="Lista de golpes"]');
  for (const expected of ['Super eficaz', 'Sem efeito', '0%', 'Golpe de status', 'não tira HP', 'Fora do catálogo', 'Sem cálculo', '2×']) {
    check(rows.includes(expected), `A lista de golpes não mostrou "${expected}".`);
  }
  const verdict = await text('section[aria-label="Veredito"]');
  for (const expected of ['Resultado', 'Derruba em', 'Aguenta', 'Quem age antes']) {
    check(verdict.includes(expected), `O veredito não mostrou "${expected}".`);
  }
  await capture(window, path.join(runDirectory, 'golpes-1440x800.png'), '[aria-label="Veredito"]');

  // Pikachu: golpe sem cálculo (efetividade desconhecida) e resistência.
  await clickByLabel('section[aria-label="Seu time"] button', 'Pikachu');
  await waitFor(contents, `${view('section[aria-label="Veredito"]')}.innerText.includes('Pikachu')`, 'troca de membro na tela de golpes');
  await assertAccuracyLines(contents, 'membro Pikachu · 1440×800', {Thunderbolt: '100%', 'Swords Dance': null});
  await logMatchupLayout(contents, 'membro Pikachu · 1440×800');
  await clickByLabel('section[aria-label="Adversário"] button', 'Pikachu');
  await waitFor(contents, `${view('section[aria-label="Veredito"]')}.innerText.includes('contra Pikachu')`, 'troca de adversário');
  check((await text('[aria-label="Lista de golpes"]')).length > 0, 'A lista de golpes ficou vazia ao trocar de adversário.');
  await capture(window, path.join(runDirectory, 'golpes-blocked-focus.png'), '[aria-label="Veredito"]');

  await setViewport(window, 1568, 880, 'viewport 1568×880 da tela de golpes');
  await delay(400);
  await assertGuideNoScroll(contents, 'na tela de golpes (1568×880)');
  await assertMatchupOverflow(contents, '1568×880');
  // Estado padrão de novo: trocar de aba remonta a tela de golpes.
  await selectGuideTab(contents, 'Equipe');
  await selectGuideTab(contents, 'Golpes');
  await waitFor(contents, `Boolean(${view('section[aria-label="Veredito"]')})`, 'tela de golpes reaberta');
  await checkStates('1568×880');
  // Dialog "Como calculamos": abre pelo botão, Esc fecha e o foco volta ao botão.
  await setViewport(window, 1568, 880, 'retorno ao viewport 1568×880 para o diálogo');
  await clickByLabel('button', 'Como calculamos');
  await waitFor(contents, `Boolean(document.querySelector('[role="dialog"]'))`, 'diálogo Como calculamos aberto');
  await capture(window, path.join(runDirectory, 'golpes-dialog-como-calculamos.png'), '[role="dialog"]');
  check(
    await evaluate(contents, `document.querySelector('[role="dialog"]')?.innerText.includes('Como calculamos') ?? false`),
    'O diálogo Como calculamos não mostra o título.',
  );
  await evaluate(
    contents,
    `(() => {
      const dialog = document.querySelector('[role="dialog"]');
      dialog?.focus();
      dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    })()`,
  );
  await waitFor(contents, `!document.querySelector('[role="dialog"]')`, 'diálogo Como calculamos fechado com Esc');
  check(
    await evaluate(contents, `document.activeElement?.textContent.includes('Como calculamos') ?? false`),
    'O foco não voltou ao botão Como calculamos ao fechar o diálogo.',
  );
  for (const [width, height] of [
    [1920, 1080],
    [1280, 680],
  ]) {
    await setViewport(window, width, height, `viewport ${width}×${height} da tela de golpes`);
    await delay(400);
    await assertMatchupOverflow(contents, `${width}×${height}`);
  }
  await setViewport(window, 1568, 880, 'retorno ao viewport 1568×880 para a captura');
  await delay(400);
  await capture(window, path.join(runDirectory, 'golpes-1568x880.png'), '[aria-label="Veredito"]');
  await setViewport(window, 1280, 800, 'viewport 1280×800 da tela de golpes');
  await delay(400);
  const stacked = await evaluate(contents, `({scrollWidth: document.documentElement.scrollWidth, width: window.innerWidth})`);
  check(
    stacked.scrollWidth <= stacked.width,
    `A tela de golpes tem rolagem horizontal em 1280px (${stacked.scrollWidth} > ${stacked.width}).`,
  );
  await assertMatchupOverflow(contents, '1280×800');
  await capture(window, path.join(runDirectory, 'golpes-1280x800-empilhada.png'), '[aria-label="Veredito"]');

  // Janela estreita: empilha, sem rolagem horizontal.
  await setViewport(window, 800, 900, 'viewport 800×900 da tela de golpes');
  await delay(400);
  const narrow = await evaluate(contents, `({scrollWidth: document.documentElement.scrollWidth, width: window.innerWidth})`);
  check(narrow.scrollWidth <= narrow.width, `A tela de golpes tem rolagem horizontal em 800px (${narrow.scrollWidth} > ${narrow.width}).`);
  await assertMatchupOverflow(contents, '800×900');
  await assertCalcButtonTarget(contents, '800×900');
  await capture(window, path.join(runDirectory, 'golpes-800x900.png'), '[aria-label="Veredito"]');

  for (const [width, height] of [
    [1440, 800],
    [1568, 880],
    [1920, 1080],
    [1568, 742],
    [1280, 680],
    [800, 900],
  ]) {
    await setViewport(window, width, height, `medida de layout ${width}×${height}`);
    await delay(400);
    const layout = await logMatchupLayout(contents, `${width}×${height}`);
    check(layout.clipped.length === 0, `Texto cortado na tela de golpes em ${width}×${height}: ${layout.clipped.join(' | ')}.`);
    if (width !== 1920) await capture(window, path.join(runDirectory, `golpes-${width}x${height}-lado.png`), '[aria-label="Veredito"]');
  }
  // Forced colors e movimento reduzido: o foco do golpe tem contorno do sistema e as animações param.
  await setViewport(window, 1440, 1000, 'retorno ao viewport padrão após a tela de golpes');
  contents.debugger.attach('1.3');
  try {
    await contents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [
        {name: 'forced-colors', value: 'active'},
        {name: 'prefers-reduced-motion', value: 'reduce'},
      ],
    });
    await delay(100);
    const media = await evaluate(
      contents,
      `(() => {
        const row = document.querySelector('[aria-label="Trainer Card"] section[aria-label="Seu time"] button[aria-pressed="true"]');
        const panel = document.querySelector('[aria-label="Trainer Card"] section[aria-label="Veredito"]');
        return {outline: getComputedStyle(row).outlineStyle, outlineWidth: getComputedStyle(row).outlineWidth, animation: getComputedStyle(panel).animationName};
      })()`,
    );
    check(
      media.outline === 'solid' && media.outlineWidth === '3px',
      `Em forced-colors o golpe selecionado perdeu o contorno (${JSON.stringify(media)}).`,
    );
    const maybe = await evaluate(
      contents,
      `(() => {const node = document.querySelector('[aria-label="Trainer Card"] [class*="maybe"]'); return node ? getComputedStyle(node).outlineStyle : null;})()`,
    );
    check(maybe === 'dashed', `Em forced-colors a faixa "pode tirar" não ficou visível (contorno ${maybe}).`);
    check(media.animation === 'none', 'Com movimento reduzido a animação de entrada do painel continua ativa.');
  } finally {
    await contents.debugger.sendCommand('Emulation.setEmulatedMedia', {features: []});
    contents.debugger.detach();
  }
  console.log('PASS tela de golpes contra o adversário (estados, rolagem, forced-colors e movimento reduzido)');

  await selectGuideTab(contents, 'Equipe');
  await switchGuideView('Busca livre');
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Trainer Card"] input[type="search"]'))`,
    'busca livre após a tela de golpes',
  );
  await setSearch('');
}

/**
 * Dica rica: abre no mouse (com atraso) e no foco do teclado, fecha com Esc, cabe na janela e não passa
 * da largura máxima de 320px. A dica é a mesma camada da dica de texto.
 */
async function exerciseRichTip(contents) {
  await waitFor(contents, `Boolean(document.querySelector('[data-rich-tip]'))`, 'golpe com dica rica na tela');
  await evaluate(
    contents,
    `(() => {
      const el = [...document.querySelectorAll('[data-rich-tip]')]
        .find((node) => node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0);
      if (!el) throw new Error('Nenhuma dica rica visível na tela.');
      el.dataset.harnessTip = '1';
      el.scrollIntoView({block: 'nearest'});
    })()`,
  );
  await delay(250);
  await evaluate(
    contents,
    `document.querySelector('[data-harness-tip="1"]')?.dispatchEvent(new PointerEvent('pointerover', {bubbles: true, pointerType: 'mouse'}))`,
  );
  await delay(900);
  const hover = await evaluate(
    contents,
    `(() => {
      const tip = document.querySelector('[role="tooltip"]');
      if (!tip) return null;
      const rect = tip.getBoundingClientRect();
      return {
        text: tip.innerText,
        label: tip.getAttribute('aria-label'),
        width: rect.width,
        inside: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth + 0.5 && rect.bottom <= innerHeight + 0.5,
      };
    })()`,
  );
  check(Boolean(hover && hover.text.length > 10), 'A dica rica não abriu ao passar o mouse.');
  check(Boolean(hover?.label), 'A dica rica abriu sem nome acessível.');
  check(Boolean(hover?.inside), 'A dica rica saiu da janela.');
  check(Boolean(hover && hover.width <= 320.5), 'A dica rica passou da largura máxima de 320px.');
  await evaluate(contents, `document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))`);
  check(!(await evaluate(contents, `Boolean(document.querySelector('[role="tooltip"]'))`)), 'Esc não fechou a dica rica aberta no mouse.');

  const focusable = await evaluate(
    contents,
    `(() => {
      const el = [...document.querySelectorAll('[data-rich-tip][tabindex="0"]')]
        .find((node) => node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0);
      if (!el) throw new Error('Nenhuma dica rica focável na tela.');
      el.focus({focusVisible: true});
      return {tabIndex: el.tabIndex, visible: el.matches(':focus-visible')};
    })()`,
  );
  check(focusable.tabIndex === 0, 'A dica rica não é alcançável pelo teclado.');
  check(focusable.visible, 'O foco do teclado não marcou a dica rica como :focus-visible.');
  await delay(150);
  const keyboard = await evaluate(
    contents,
    `(() => {
      const tip = document.querySelector('[role="tooltip"]');
      return tip ? tip.innerText : null;
    })()`,
  );
  check(Boolean(keyboard && keyboard.length > 10), 'A dica rica não abriu com o foco do teclado.');
  await evaluate(contents, `document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))`);
  check(
    !(await evaluate(contents, `Boolean(document.querySelector('[role="tooltip"]'))`)),
    'Esc não fechou a dica rica aberta no teclado.',
  );
  check(!(await evaluate(contents, `Boolean(document.querySelector('[data-rich-tip][title]'))`)), 'A dica rica usa o atributo title.');
  console.log('PASS dica rica: mouse, teclado, Esc, largura e bordas da janela');
}

async function exerciseGuideWorkspace(window) {
  const contents = window.webContents;
  await navigate(contents, 'Guia');
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Trainer Card"]')?.innerText.includes('Level cap') && document.querySelector('[aria-label="Kanto: Não obtido"]'))`,
    'Trainer Card com o progresso do mundo no guia',
  );
  const progressText = await evaluate(contents, `document.querySelector('[aria-label="Trainer Card"]')?.innerText || ''`);
  check(
    progressText.includes('Level cap') &&
      (await evaluate(
        contents,
        `Boolean(document.querySelector('[aria-label="Trainer Card"] [aria-label^="Insígnias"]') && document.querySelector('[aria-label="Trainer Card"] [aria-label^="Pika Star"]'))`,
      )),
    'O Trainer Card não mostrou o cap, as insígnias e os selos Pika Star da leitura sintética.',
  );
  const defaultCap = await evaluate(
    contents,
    `(() => {
      const label = [...document.querySelectorAll('label')].find(node => node.textContent.trim().startsWith('Level cap atual'));
      const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
      return {placeholder: input?.getAttribute('placeholder'), required: Boolean(input?.closest('[data-required="true"]'))};
    })()`,
  );
  check(defaultCap.placeholder === '21' && !defaultCap.required, 'O cap do progresso não foi aplicado como padrão editável.');
  await waitForGuideNotices(
    contents,
    `document.body.innerText.includes('Time de 0 contra') && document.querySelector('[aria-label="Excluídos pelo level cap"]')?.innerText.includes('acima do level cap (21)')`,
    'o cap padrão do progresso exclui o Gardevoir acima do limite',
  );
  await setLevelCapField(contents, 30);
  await waitForGuideNotices(
    contents,
    `document.body.innerText.includes('Time de 1 contra')`,
    'time do guia montado com o override manual do cap',
  );
  const text = await evaluate(
    contents,
    "document.querySelector('[aria-labelledby]')?.closest('main')?.innerText || document.body.innerText",
  );
  check(
    !text.includes('Próxima etapa') && !text.includes('Comparado à sua party') && !text.includes('Progresso do mundo'),
    'A tela Guia ainda mostra interface substituída pelo Trainer Card.',
  );
  check(
    await evaluate(
      contents,
      `Boolean(document.querySelector('[aria-label="Trainer Card"]')) && !document.querySelector('[aria-label="Trainer Card"] [aria-label="Equipe recomendada"]')?.closest('[aria-label="Próximo desafio"]')`,
    ),
    'A equipe do objetivo sintético não deveria aparecer no desafio de outra etapa.',
  );
  check(
    await evaluate(
      contents,
      `(() => {
        const hero = document.querySelector('[aria-label="Próximo desafio"], [aria-label="Desafio escolhido"]');
        return !hero?.querySelector('ol[aria-label="Equipe recomendada"]') && hero?.innerText.includes('Monte o time para este desafio para ver a sua equipe aqui.');
      })()`,
    ),
    'O Trainer Card mostrou a equipe de outro treinador em vez do aviso para montar o time do desafio.',
  );
  check(
    !(await evaluate(
      contents,
      `Boolean(document.querySelector('[aria-label="Party de hoje"], section[aria-label="Fora do time recomendado"]'))`,
    )),
    'A aba de detalhes ainda mostra a arrumação da party que agora vive no Trainer Card.',
  );

  // Próximo desafio: equipe e dados de spawn vêm do trainers.json real pelo IPC de detalhe.
  await waitFor(
    contents,
    `(() => {
      const heroNode = document.querySelector('[aria-label="Próximo desafio"]');
      const hero = heroNode?.innerText || '';
      return Boolean(heroNode?.querySelector('[aria-label="Como encontrar"]')) && Boolean(heroNode.querySelector('section[aria-label="Quem responde a cada um"]')) && hero.includes('Item de Assinatura') && hero.includes('Level cap');
    })()`,
    'dados de spawn do próximo desafio no Trainer Card',
  );
  const trainerCardText = await evaluate(contents, `document.querySelector('[aria-label="Trainer Card"]')?.innerText || ''`);
  check(
    trainerCardText.includes('Trainer Card') &&
      trainerCardText.toLowerCase().includes('radical red') &&
      (await evaluate(contents, `Boolean(document.querySelector('[aria-label="Trainer Card"] [aria-label*="Vitórias na série"]'))`)),
    'O Trainer Card não exibiu o título, a série e as vitórias.',
  );
  const optionCount = `document.querySelectorAll('[aria-label="Etapas da campanha"] [role="option"]').length`;
  const stagesCount = await evaluate(contents, optionCount);
  check(stagesCount > 0, 'A lista de etapas da campanha está vazia.');
  await waitFor(
    contents,
    `(() => { const button = document.querySelector('[aria-label="Treinador"] button[aria-label*="informado por você"]'); return Boolean(button) && !button.getAttribute('aria-label').includes('desconhecido'); })()`,
    'level cap informado exibido no Trainer Card',
  );
  await capture(window, screenshotPaths.trainerCard, '[aria-label="Trainer Card"]');
  for (const layout of [
    {width: 1200, shot: 'trainerCard1200'},
    {width: 800, shot: 'trainerCard800'},
  ]) {
    window.setContentSize(layout.width, 1000);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport do Trainer Card em ${layout.width}px`);
    const overflow = await evaluate(
      contents,
      `(() => {
        const card = document.querySelector('[aria-label="Trainer Card"]');
        return document.documentElement.scrollWidth > document.documentElement.clientWidth || card.scrollWidth > card.clientWidth;
      })()`,
    );
    check(!overflow, `O Trainer Card em ${layout.width}px gerou rolagem horizontal.`);
    await capture(window, screenshotPaths[layout.shot], '[aria-label="Trainer Card"]');
  }
  window.setContentSize(1440, 1000);
  await waitFor(contents, 'window.innerWidth === 1440', 'retorno ao viewport padrão após o Trainer Card');

  const campaignData = require('../data/guide/campaign.json');
  const switchGuideView = (label) =>
    evaluate(
      contents,
      `(() => {
        const option = [...document.querySelectorAll('[aria-label="Objetivo do guia"] label')].find(node => node.textContent.trim() === ${JSON.stringify(label)});
        if (!option) throw new Error('Opção ${label} do Objetivo do guia não encontrada.');
        option.click();
      })()`,
    );
  const clickCardButton = (labelStart) =>
    evaluate(
      contents,
      `(() => {
        const button = [...document.querySelectorAll('[aria-label="Trainer Card"] button')].find(node => node.textContent.trim().startsWith(${JSON.stringify(labelStart)}));
        if (!button) throw new Error('Botão ${labelStart} não encontrado no Trainer Card.');
        button.click();
      })()`,
    );

  // Trilha: a lista completa é um painel sob a faixa; o botão fica no mesmo lugar e só troca rótulo e chevron.
  const trailToggle = () =>
    evaluate(
      contents,
      `(() => {
        const button = [...document.querySelectorAll('[aria-label="Trainer Card"] button[aria-controls]')].find(node => /^Mostrar/.test(node.textContent.trim()));
        const box = button.getBoundingClientRect();
        const panel = document.getElementById(button.getAttribute('aria-controls')).getBoundingClientRect();
        const strip = button.parentElement.getBoundingClientRect();
        const card = document.querySelector('[aria-label="Trainer Card"]').getBoundingClientRect();
        return {x: box.x, y: box.y, w: box.width, h: box.height, expanded: button.getAttribute('aria-expanded'), text: button.textContent.trim(),
          panel: {left: panel.left, right: panel.right, top: panel.top, bottom: panel.bottom}, strip: {left: strip.left, right: strip.right, bottom: strip.bottom},
          card: {left: card.left, right: card.right, bottom: card.bottom}};
      })()`,
    );
  const closedToggle = await trailToggle();
  check(
    closedToggle.expanded === 'false' && closedToggle.text.startsWith('Mostrar todas as etapas'),
    'O botão da trilha fechada está com o estado errado.',
  );
  await clickCardButton('Mostrar todas as etapas');
  await waitFor(contents, `${optionCount} === ${campaignData.radicalred.stages.length}`, 'todas as etapas da série na trilha');
  const openToggle = await trailToggle();
  const near = (a, b) => Math.abs(a - b) <= 0.5;
  check(
    openToggle.expanded === 'true' &&
      openToggle.text.startsWith('Mostrar menos') &&
      near(openToggle.x, closedToggle.x) &&
      near(openToggle.y, closedToggle.y) &&
      near(openToggle.w, closedToggle.w) &&
      near(openToggle.h, closedToggle.h),
    'O botão da trilha mudou de lugar ou de tamanho ao expandir.',
  );
  check(
    near(openToggle.panel.left, openToggle.strip.left) &&
      near(openToggle.panel.right, openToggle.strip.right) &&
      openToggle.panel.top >= openToggle.strip.bottom &&
      openToggle.panel.bottom <= openToggle.card.bottom &&
      openToggle.panel.left >= openToggle.card.left &&
      openToggle.panel.right <= openToggle.card.right,
    'A lista completa de etapas não ficou dentro do cartão, sob a faixa e com a largura dela.',
  );
  await evaluate(contents, `document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))`);
  await waitFor(contents, `${optionCount} === ${stagesCount}`, 'Esc fecha a lista completa de etapas');
  await clickCardButton('Mostrar todas as etapas');
  await waitFor(contents, `${optionCount} === ${campaignData.radicalred.stages.length}`, 'lista completa reaberta após Esc');
  await evaluate(
    contents,
    `document.querySelector('[aria-label="Trainer Card"] section[aria-label="Treinador"]').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}))`,
  );
  await waitFor(contents, `${optionCount} === ${stagesCount}`, 'clique fora fecha a lista completa de etapas');
  await clickCardButton('Mostrar todas as etapas');
  await waitFor(
    contents,
    `${optionCount} === ${campaignData.radicalred.stages.length}`,
    'lista completa reaberta para escolher Leader Brock',
  );
  // Leader Brock (vencido na leitura sintética) só aparece com todas as etapas; o desafio mostra os dados reais do RCT.
  await evaluate(
    contents,
    `(() => {
      const option = [...document.querySelectorAll('[aria-label="Etapas da campanha"] [role="option"]')].find(node => node.getAttribute('aria-label') === 'Leader Brock');
      if (!option) throw new Error('Leader Brock não está na trilha completa.');
      option.click();
    })()`,
  );
  await waitFor(
    contents,
    `(() => {
      const hero = document.querySelector('[aria-label="Desafio escolhido"], [aria-label="Próximo desafio"]')?.innerText || '';
      return hero.includes('Leader Brock') && hero.includes('Hard Stone') && hero.includes('Caverna');
    })()`,
    'Leader Brock com item de assinatura e biomas no Trainer Card',
  );
  const brockText = await evaluate(
    contents,
    `document.querySelector('[aria-label="Desafio escolhido"], [aria-label="Próximo desafio"]')?.innerText || ''`,
  );
  check(
    brockText.includes('15 → 21') &&
      brockText.includes('Líder de Ginásio') &&
      (await evaluate(contents, `Boolean(document.querySelector('[aria-label="Trainer Card"] [aria-label="Como encontrar"]'))`)),
    'O desafio de Leader Brock não mostrou a progressão de level cap e "Como encontrar".',
  );
  // Montado para o desafio escolhido: a equipe recomendada vive dentro do Trainer Card.
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Trainer Card"] ol[aria-label="Equipe recomendada"] > li[data-change="mantém"][data-slot="1"]'))`,
    'equipe recomendada dentro do Trainer Card para o desafio escolhido',
  );
  await capture(window, screenshotPaths.trainerCard, '[aria-label="Trainer Card"]');
  await exerciseRichTip(contents);
  const partyCard = await evaluate(
    contents,
    `({
      swap: Boolean(document.querySelector('[aria-label="Trainer Card"] [aria-label="no lugar de Bulbasaur"]')),
      footer: document.querySelector('[aria-label="Próximo desafio"], [aria-label="Desafio escolhido"]')?.innerText || '',
      details: document.querySelectorAll('ol[aria-label="Equipe recomendada"] > li[data-change="mantém"][data-slot="1"]').length,
    })`,
  );
  check(!partyCard.swap, 'O Trainer Card mostrou uma troca de Pokémon que o fixture não tem.');
  check(
    partyCard.footer.includes('0 entram · 1 saem da party'),
    'O rodapé do Trainer Card não resumiu a arrumação da party (0 entram · 1 saem).',
  );
  await evaluate(
    contents,
    `[...document.querySelectorAll('[aria-label="Trainer Card"] button')].find(node => node.textContent.trim().startsWith('Como arrumar a party')).click()`,
  );
  await waitFor(
    contents,
    `document.querySelector('ol[aria-label="Como arrumar a party"]')?.innerText.includes('Guarde no PC: Bulbasaur.')`,
    'passos de arrumação da party no rodapé do Trainer Card',
  );
  // Etapa com várias equipes possíveis: linha compacta "RCT sorteia a equipe" com pílulas A, B, C.
  await clickCardButton('Mostrar todas as etapas');
  await waitFor(contents, `${optionCount} === ${campaignData.radicalred.stages.length}`, 'lista completa reaberta para a etapa ambígua');
  const ambiguousStage = Object.values(campaignData.radicalred.stages).find(
    (stage) => stage.ambiguous && stage.variants.filter((variant) => variant.format === 'singles').length > 1,
  );
  await evaluate(
    contents,
    `(() => {
      const option = [...document.querySelectorAll('[aria-label="Etapas da campanha"] [role="option"]')].find(node => node.getAttribute('aria-label') === ${JSON.stringify(ambiguousStage.name)});
      if (!option) throw new Error('Etapa ambígua não está na trilha completa.');
      option.click();
    })()`,
  );
  await waitFor(
    contents,
    `(() => {
      const group = document.querySelector('[role="radiogroup"][aria-label=${JSON.stringify(`Equipe de ${ambiguousStage.name}`)}]');
      const hero = document.querySelector('[aria-label="Desafio escolhido"], [aria-label="Próximo desafio"]');
      return group && group.querySelectorAll('[role="radio"]').length >= 2 && hero.innerText.includes('RCT sorteia a equipe:') && hero.innerText.includes('vencer qualquer uma conta');
    })()`,
    'seletor compacto de equipe da etapa ambígua',
  );
  // Escolher a etapa fecha a lista completa: o botão volta ao rótulo curto e a trilha ao recorte.
  await waitFor(contents, `${optionCount} === ${stagesCount}`, 'trilha recolhida de volta');

  // Seleção de etapa e detalhe do desafio.
  const firstStage = await evaluate(
    contents,
    `(() => {
      const stageOption = document.querySelector('[aria-label="Etapas da campanha"] [role="option"]');
      if (!stageOption) throw new Error('Nenhuma etapa encontrada no Trainer Card.');
      stageOption.click();
      return stageOption.getAttribute('aria-label');
    })()`,
  );
  await waitFor(
    contents,
    `(() => {
      const hero = document.querySelector('[aria-label="Próximo desafio"], [aria-label="Desafio escolhido"]')?.innerText || '';
      return hero.includes(${JSON.stringify(firstStage)}) && hero.includes('Level cap') && hero.includes('Requisitos');
    })()`,
    'desafio da etapa selecionada no Trainer Card',
  );

  // Busca livre: filtra a campanha e alcança qualquer treinador fora dela; depois restaura o objetivo sintético da fixture.
  const searchInput = `document.querySelector('[aria-label="Trainer Card"] input[type="search"]')`;
  const setSearch = (value) =>
    evaluate(
      contents,
      `(() => {
        const search = ${searchInput};
        if (!search) throw new Error('Campo de busca do Trainer Card não encontrado.');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(search, ${JSON.stringify(value)});
        search.dispatchEvent(new Event('input', {bubbles: true}));
      })()`,
    );
  await switchGuideView('Busca livre');
  const allStages = Object.values(campaignData).reduce((sum, series) => sum + series.stages.length, 0);
  await waitFor(contents, `${optionCount} === ${allStages}`, 'todas as séries listadas na busca livre sem filtro');
  await setSearch('Misty');
  await waitFor(
    contents,
    `(() => {
      const names = [...document.querySelectorAll('[aria-label="Etapas da campanha"] [role="option"]')].map(n => n.innerText);
      return names.length > 0 && names.every(name => name.includes('Misty'));
    })()`,
    'filtro de busca do Trainer Card por "Misty"',
  );
  await evaluate(
    contents,
    `(() => {
      const clearBtn = document.querySelector('[aria-label="Trainer Card"] button[aria-label="Limpar busca"]');
      if (!clearBtn) throw new Error('Botão Limpar busca não encontrado.');
      clearBtn.click();
    })()`,
  );
  await waitFor(contents, `${optionCount} === ${allStages}`, 'restauração da lista completa após limpar busca');
  await exerciseMatchupView(window, {setSearch, switchGuideView});
  await setSearch('Sintetico');
  await waitFor(
    contents,
    `[...document.querySelectorAll('[aria-label="Trainer Card"] button')].some(b => b.textContent.includes('Treinador Sintético'))`,
    'treinador sintético disponível na busca livre fora da campanha',
  );
  await evaluate(
    contents,
    `(() => {
      const btn = [...document.querySelectorAll('[aria-label="Trainer Card"] button')].find(b => b.textContent.includes('Treinador Sintético'));
      if (!btn) throw new Error('Botão do Treinador Sintético não encontrado na busca livre.');
      btn.click();
    })()`,
  );
  // Selecionar o resultado fecha o painel de busca e volta para a campanha.
  await switchGuideView('Campanha');
  await waitFor(contents, `${optionCount} === ${stagesCount}`, 'trilha da campanha visível após restaurar treinador sintético');

  // Treinador da busca livre: a equipe e os detalhes do membro selecionado vivem dentro do Trainer Card.
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Trainer Card"] ol[aria-label="Equipe recomendada"] > li[data-change="mantém"][data-slot="1"] button[aria-pressed="true"]'))`,
    'primeiro slot da equipe selecionado por padrão no Trainer Card',
  );
  const detailText = await evaluate(
    contents,
    `document.querySelector('[aria-label="Trainer Card"] section[aria-label="Detalhes de Gardevoir"]')?.textContent || ''`,
  );
  for (const expected of [
    'Gardevoir entra porque vence 1 de 2 adversários',
    'Choice Specs aumenta as vitórias de 1 para 2.',
    'obter',
    'Abre a batalha contra Floatzel',
    'Vale adquirir',
    'Moonblast (nível 35) no lugar de Confusion · +12.5%',
  ]) {
    check(detailText.includes(expected), `O painel de detalhes do Gardevoir não mostrou "${expected}".`);
  }
  check(/\d+–\d+%/.test(detailText), 'O painel de detalhes do Gardevoir não mostrou a faixa de dano dos golpes.');
  check(
    detailText.includes('Táticas') && detailText.includes('Thunder Wave em Floatzel'),
    'O detalhe do Gardevoir não mostrou as táticas.',
  );
  const threatPoint = await evaluate(
    contents,
    `(() => {
      const chip = document.querySelector('[data-tooltip^="Metade ou mais"]');
      if (!chip) throw new Error('A marca de ameaça com tooltip não foi encontrada.');
      const rect = chip.getBoundingClientRect();
      return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
    })()`,
  );
  contents.sendInputEvent({type: 'mouseMove', x: threatPoint.x, y: threatPoint.y});
  await waitFor(
    contents,
    `(document.querySelector('[role="tooltip"]')?.textContent || '').includes('Metade ou mais dos seus Pokémon')`,
    'tooltip próprio da marca de ameaça',
  );
  await capture(window, screenshotPaths.tooltip, '[aria-label="Trainer Card"]');
  contents.sendInputEvent({type: 'mouseMove', x: 2, y: 2});
  await waitFor(contents, `!document.querySelector('[role="tooltip"]')`, 'tooltip some ao tirar o mouse');
  const answers = await evaluate(
    contents,
    `(() => {
      const section = document.querySelector('[aria-label="Trainer Card"] section[aria-label="Quem responde a cada um"]');
      return {
        note: section?.textContent.includes('Estimativa 1 contra 1, HP cheio, sem status nem crítico') ?? false,
        rows: [...(section?.querySelectorAll('ul > li') ?? [])].map(item => ({
          text: item.textContent,
          lost: Boolean(item.querySelector('[data-outcome="perde"][data-unanswered]')),
          won: Boolean(item.querySelector('[data-outcome="vence"]')),
          verdict: item.querySelector('[class*="verdict"]')?.textContent,
          threat: item.textContent.includes('ameaça'),
        })),
      };
    })()`,
  );
  check(
    answers.note &&
      answers.rows.length === 2 &&
      answers.rows[0].text.includes('Floatzel') &&
      answers.rows[0].lost &&
      answers.rows[0].text.includes('sem resposta boa') &&
      !answers.rows[0].threat &&
      answers.rows[1].text.includes('Bulbasaur') &&
      answers.rows[1].won &&
      answers.rows[1].verdict === 'segura' &&
      answers.rows[1].threat &&
      answers.rows[1].text.includes('Psychic'),
    'A coluna "Quem responde a cada um" não mostrou Floatzel sem resposta, nem Bulbasaur como ameaça que o membro segura com o golpe a usar.',
  );
  const slotButtons = await evaluate(
    contents,
    `(() => {
      const tile = document.querySelector('[aria-label="Trainer Card"] button[aria-label="Ver quem responde a Floatzel"]');
      if (!tile) throw new Error('Tile do adversário não encontrado no Trainer Card.');
      tile.click();
      return document.querySelectorAll('ol[aria-label="Equipe recomendada"] > li button').length;
    })()`,
  );
  check(slotButtons === 1, 'Cada slot da equipe recomendada deve ser um botão selecionável.');
  check(
    !(await evaluate(contents, `/\\blead\\b|respondedor/i.test(document.querySelector('[aria-label="Trainer Card"]').innerText)`)),
    'O Trainer Card usou "lead" ou "respondedor" no texto visível.',
  );

  // PvE geral no mesmo molde: faixa, cobertura, seis linhas e o detalhe do membro, sem a linha "Ele".
  await switchGuideView('PvE geral');
  await waitFor(
    contents,
    `(() => {
      const hero = document.querySelector('[aria-label="Objetivo PvE"]');
      return Boolean(hero?.querySelector('ol[aria-label="Sua equipe"] > li button')) && Boolean(hero.querySelector('ul[aria-label="Golpes do membro"] > li'));
    })()`,
    'PvE geral com equipe, jornada e golpes dentro do Trainer Card',
  );
  const pveText = await evaluate(contents, `document.querySelector('[aria-label="Objetivo PvE"]').innerText`);
  const pveCardText = await evaluate(contents, `document.querySelector('[aria-label="Trainer Card"]').innerText`);
  check(
    pveCardText.toLowerCase().includes('sua faixa · nv.') &&
      pveText.includes('adversários da sua faixa') &&
      pveText.includes('Hoje') &&
      pveText.includes('Próximo passo') &&
      !(await evaluate(
        contents,
        `Boolean(document.querySelector('[aria-label="Objetivo PvE"] section[aria-label="Quem responde a cada um"]'))`,
      )),
    'O PvE geral não mostrou a faixa, a cobertura e as colunas de hoje/próximo passo, ou ainda tem a linha "Ele".',
  );
  check(
    !/MONTAR DE NOVO|Montar de novo|Objetivo atual/i.test(pveText),
    'O PvE geral ainda mostrou o rodapé antigo "Objetivo atual / Montar de novo".',
  );
  await switchGuideView('Campanha');
  await waitFor(contents, `${optionCount} === ${stagesCount}`, 'campanha visível depois do PvE geral');

  // Cap abaixo do nível do membro (Gardevoir Nv. 30): ele sai do time e aparece como excluído pelo level cap.
  await setLevelCapField(contents, 20);
  await openGuideNotices(contents);
  await waitFor(
    contents,
    `document.body.innerText.includes('Fora do time pelo level cap') && document.body.innerText.includes('Time de 0 contra')`,
    'time remontado sem o membro acima do level cap',
  );
  const capText = await evaluate(contents, `document.querySelector('section[aria-label="Excluídos pelo level cap"]')?.innerText || ''`);
  check(
    capText.includes('Gardevoir') && capText.includes('acima do level cap (20)'),
    'O membro acima do level cap não aparece em "Fora do time pelo level cap" com o motivo.',
  );
  await capture(window, screenshotPaths.guideCapExcluded, 'section[aria-label="Excluídos pelo level cap"]');
  const respectedWarning = await evaluate(contents, `document.querySelector('section[aria-label="Acima do level cap"]')?.innerText || ''`);
  check(
    respectedWarning.includes('impede a luta contra o treinador') && respectedWarning.includes('guarde no PC'),
    'Com o cap respeitado, o membro da party fora do time deve avisar que bloqueia a luta e precisa ir para o PC.',
  );
  await closeGuideNotices(contents);
  // Toggle desligado: ninguém é excluído e o aviso pede baixar o nível ou guardar no PC.
  await evaluate(
    contents,
    `(() => {
    const toggle = [...document.querySelectorAll('input[role="switch"]')].find(node => node.closest('label')?.innerText.includes('Respeitar level cap'));
    if (!toggle) throw new Error('Toggle Respeitar level cap não encontrado.');
    toggle.click();
  })()`,
  );
  await openGuideNotices(contents);
  await waitFor(
    contents,
    `document.body.innerText.includes('Time de 1 contra') && !document.body.innerText.includes('Fora do time pelo level cap')`,
    'time ideal sem exclusão com o toggle desligado',
  );
  const ignoredWarning = await evaluate(contents, `document.querySelector('section[aria-label="Acima do level cap"]')?.innerText || ''`);
  check(
    ignoredWarning.includes('Gardevoir') && ignoredWarning.includes('baixe o nível para 20'),
    'Com o toggle desligado, o membro acima do cap deve avisar para baixar o nível ou guardar no PC.',
  );
  await capture(window, screenshotPaths.guideCapIgnored, 'section[aria-label="Acima do level cap"]');
  await closeGuideNotices(contents);
  await evaluate(
    contents,
    `[...document.querySelectorAll('input[role="switch"]')].find(node => node.closest('label')?.innerText.includes('Respeitar level cap'))?.click()`,
  );
  await waitForGuideNotices(contents, `document.body.innerText.includes('Fora do time pelo level cap')`, 'toggle religado volta a excluir');
  await setLevelCapField(contents, '');
  await waitForGuideNotices(
    contents,
    `document.body.innerText.includes('Time de 0 contra') && document.body.innerText.includes('acima do level cap (21)')`,
    'limpar o cap manual restaura o cap padrão do progresso',
  );
  await evaluate(
    contents,
    `[...document.querySelectorAll('input[role="switch"]')].find(node => node.closest('label')?.innerText.includes('Respeitar level cap'))?.click()`,
  );
  await waitFor(
    contents,
    `document.querySelectorAll('[aria-label="Trainer Card"] ol[aria-label="Equipe recomendada"] > li').length === 1`,
    'time mantido com cap do progresso e respeito desligado',
  );
  await capture(window, screenshotPaths.guide1440, '[aria-label="Trainer Card"]');
  await assertGuideNoScroll(contents, 'na vista Equipe');
  await openGuideNotices(contents);
  await capture(window, screenshotPaths.guideNotices, '[role="dialog"]');
  await closeGuideNotices(contents);
  const guideArtwork = await evaluate(
    contents,
    `[...document.querySelectorAll('ol[aria-label="Equipe recomendada"] figure[data-artwork]')].map(node => node.dataset.artwork)`,
  );
  check(
    guideArtwork.length > 0 && guideArtwork.every((source) => source !== 'none'),
    'Alguma espécie das fixtures do Guia apareceu sem imagem (ícone neutro).',
  );

  await selectGuideTab(contents, 'Plano de batalha');
  await waitFor(
    contents,
    `Boolean(document.querySelector('ol[aria-label="Confronto por adversário"] > li'))`,
    'plano de batalha do motor sintético',
  );
  await assertGuideNoScroll(contents, 'com uma ferramenta aberta');
  const planText = await evaluate(
    contents,
    `document.querySelector('[aria-label="Trainer Card"] section[aria-label="Plano de batalha"]')?.innerText || ''`,
  );
  for (const expected of ['Plano de batalha', 'Simulação da batalha', 'Adversários derrotados: 1 de 2', 'Riscos da batalha']) {
    check(planText.toLowerCase().includes(expected.toLowerCase()), `O plano de batalha não mostrou "${expected}".`);
  }
  check(!/vit[óo]ria garantida|vai vencer|voc[êe] vence|garant/i.test(planText), 'O plano de batalha contém texto que promete vitória.');
  await clickButton(contents, 'Como calculamos');
  check(
    await evaluate(
      contents,
      `Boolean(document.querySelector('section[aria-label="Hipóteses do cálculo"]') && document.querySelector('section[aria-label="Limites do cálculo"]'))`,
    ),
    'O "Como calculamos" do plano de batalha não mostrou hipóteses e limites.',
  );
  await clickButton(contents, 'Como calculamos');
  await capture(window, screenshotPaths.battlePlan, '[aria-label="Trainer Card"] section[aria-label="Plano de batalha"]');
  const entryCount = await evaluate(contents, `document.querySelectorAll('ol[aria-label="Confronto por adversário"] > li').length`);
  check(entryCount >= 1, 'O plano de batalha não listou adversários.');
  for (const layout of [
    {width: 1200, shot: 'battlePlan1200'},
    {width: 800, shot: 'battlePlan800'},
  ]) {
    window.setContentSize(layout.width, 1000);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport do plano de batalha em ${layout.width}px`);
    const overflow = await evaluate(contents, '(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)()');
    check(!overflow, `O plano de batalha em ${layout.width}px gerou rolagem horizontal.`);
    await capture(window, screenshotPaths[layout.shot], '[aria-label="Trainer Card"] section[aria-label="Plano de batalha"]');
  }
  window.setContentSize(1440, 1000);
  await waitFor(contents, 'window.innerWidth === 1440', 'retorno ao viewport padrão após o plano de batalha');

  await selectGuideTab(contents, 'Evoluir e treinar');
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Trilha de evolução e treino"]')) && Boolean(document.querySelector('section[aria-label="Atributos"]')) && Boolean(document.querySelector('section[aria-label="Como treinar"]')) && document.body.innerText.includes('Para ir mais rápido')`,
    'trilha, atributos e treino do motor sintético',
  );
  const growthText = await evaluate(contents, `document.querySelector('[aria-label="Trainer Card"]').innerText`);
  for (const expected of [
    'Evoluir e treinar',
    'Forma final',
    'Golpes que mudam de nível',
    'Atributos',
    'Como treinar',
    'Para ir mais rápido',
  ]) {
    check(growthText.toLowerCase().includes(expected.toLowerCase()), `A aba Evoluir e treinar não mostrou "${expected}".`);
  }
  await capture(window, screenshotPaths.evolutions, '[aria-label="Trilha de evolução e treino"]');

  // Cap padrão do progresso: o campo continua com o valor do progresso, sem confundi-lo com um cap digitado.
  const capBeforeTraining = await evaluate(
    contents,
    `(() => {
      const label = [...document.querySelectorAll('label')].find((node) => node.textContent.trim().startsWith('Level cap atual'));
      const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
      const respectLevelCap = [...document.querySelectorAll('input[role="switch"]')].find((node) =>
        node.closest('label')?.innerText.includes('Respeitar level cap'),
      );
      return {input: input?.value, placeholder: input?.getAttribute('placeholder'), respected: respectLevelCap?.checked};
    })()`,
  );
  check(
    capBeforeTraining.input === '' && capBeforeTraining.placeholder === '21' && capBeforeTraining.respected === false,
    'O campo manual ou o level cap padrão não estava no estado esperado para as evoluções.',
  );
  const progressGrowth = await evaluate(contents, `document.querySelector('[aria-label="Trainer Card"]')?.innerText || ''`);
  check(progressGrowth.includes('Gardevoir'), 'A aba Evoluir e treinar não mostrou o membro da demonstração sintética.');

  await selectGuideTab(contents, 'Capturas');
  await waitFor(
    contents,
    `Boolean(document.querySelector('section[aria-label="Crescem com você"] button[aria-pressed]')) && Boolean(document.querySelector('section[aria-label="Já chegam fortes"] button[aria-pressed]'))`,
    'capturas do motor sintético',
  );
  const captureText = await evaluate(contents, `document.querySelector('[aria-label="Trainer Card"]').innerText`);
  for (const expected of [
    'Crescem com você',
    'Já chegam fortes',
    'Stufful',
    'Gyarados',
    'No lugar do',
    'Onde aparece',
    'adversários vencidos com ele na equipe',
  ]) {
    check(captureText.toLowerCase().includes(expected.toLowerCase()), `A seção de capturas não mostrou "${expected}".`);
  }
  await capture(window, screenshotPaths.captures, 'section[aria-label="Crescem com você"]');
  for (const layout of [
    {width: 1280, height: 680, evolutions: 'evolutions1280', captures: 'captures1280'},
    {width: 1568, height: 742, evolutions: 'evolutions1568x742', captures: 'captures1568x742'},
    {width: 1568, height: 880, evolutions: 'evolutions1568x880', captures: 'captures1568x880'},
    {width: 1200, height: 1000, evolutions: 'evolutions1200', captures: 'captures1200'},
    {width: 800, height: 1000, evolutions: 'evolutions800', captures: 'captures800'},
  ]) {
    window.setContentSize(layout.width, layout.height);
    await waitFor(
      contents,
      `window.innerWidth === ${layout.width}`,
      `viewport de evoluções e capturas em ${layout.width}×${layout.height}`,
    );
    const overflow = await evaluate(contents, '(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)()');
    check(!overflow, `Evoluir e treinar e capturas em ${layout.width}×${layout.height} geraram rolagem horizontal.`);
    await selectGuideTab(contents, 'Evoluir e treinar');
    await capture(window, screenshotPaths[layout.evolutions], '[aria-label="Trilha de evolução e treino"]');
    await selectGuideTab(contents, 'Capturas');
    await capture(window, screenshotPaths[layout.captures], 'section[aria-label="Crescem com você"]');
  }
  window.setContentSize(1440, 1000);
  await waitFor(contents, 'window.innerWidth === 1440', 'retorno ao viewport padrão após evoluções e capturas');
  // Informar o cap remonta o time de líder (cap 30 não exclui a Gardevoir Nv. 30); os planos derivados do time antigo são descartados.
  await setLevelCapField(contents, 30);
  // Confirme o resultado atualizado com o cap efetivo 30, não só o valor recém-digitado.
  // O time vive no Trainer Card; as exclusões e hipóteses ficam logo abaixo dele.
  await selectGuideTab(contents, 'Equipe');
  await openGuideNotices(contents);
  await clickButton(contents, 'Exclusões, hipóteses e limites');
  await waitFor(
    contents,
    `(() => {
      const label = [...document.querySelectorAll('label')].find(node => node.textContent.trim().startsWith('Level cap atual'));
      const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
      const team = document.querySelector('[aria-label="Trainer Card"] ol[aria-label="Equipe recomendada"]');
      const result = document.querySelector('[data-stale]');
      const assumptions = document.querySelector('section[aria-label="Hipóteses"]');
      return input?.value === '30' &&
        team?.children.length === 1 &&
        result?.getAttribute('data-stale') !== 'true' &&
        !document.querySelector('[aria-label="Acima do level cap"]') &&
        assumptions &&
        !assumptions.innerText.includes('level cap não foi informado');
    })()`,
    'time do guia recalculado com o level cap efetivo 30',
  );
  await closeGuideNotices(contents);
  await selectGuideTab(contents, 'Evoluir e treinar');
  await waitFor(
    contents,
    `Boolean(document.querySelector('[aria-label="Trilha de evolução e treino"]')) && document.body.innerText.includes('Para ir mais rápido')`,
    'evoluções e treino recalculados com o level cap informado',
  );

  // O treino usa o cap informado e mantém os mesmos seis membros da perspectiva.
  const informedTraining = await evaluate(contents, `document.querySelector('[aria-label="Trainer Card"]')?.innerText || ''`);
  for (const expected of ['Gardevoir', 'Atributos', 'Como treinar', 'Para ir mais rápido']) {
    check(
      informedTraining.toLowerCase().includes(expected.toLowerCase()),
      `Evoluir e treinar com cap informado não mostrou "${expected}".`,
    );
  }
  await capture(window, screenshotPaths.training, '[aria-label="Trilha de evolução e treino"]');

  await selectGuideTab(contents, 'Equipe');
  await clickButton(contents, 'Ver detalhes');
  await waitFor(contents, "document.body.innerText.includes('Ver cálculo')", 'detalhes do card do guia');
  await evaluate(
    contents,
    `(() => {
    const item = [...document.querySelectorAll('ul li')].find(node => node.textContent.includes('Confusion') && node.querySelector('button'));
    if (!item) throw new Error('Linha de cálculo do golpe não encontrada.');
    item.querySelector('button').click();
  })()`,
  );
  await waitFor(contents, "Boolean(document.querySelector('.real-damage-planner'))", 'Dano aberto pelo Ver cálculo do guia');
  check(
    await evaluate(
      contents,
      `(() => {
      const row = document.querySelector('.real-damage-planner [data-role="candidate"]');
      return (row?.getAttribute('data-move-id') || '').endsWith('confusion');
    })()`,
    ),
    'Ver cálculo não pré-selecionou o golpe aprendido do guia no Dano.',
  );
  // Confusion está fora do subconjunto compatível do Dano; devolve um candidato calculável para os fluxos seguintes.
  await chooseSelect(contents, 'Comparar com', 'Seed Bomb');
  await clickButton(contents, 'Voltar ao guia');
  await waitFor(
    contents,
    `document.querySelectorAll('[aria-label="Trainer Card"] ol[aria-label="Equipe recomendada"] > li').length === 1`,
    'retorno ao guia sem perder o time',
  );
  check(
    await evaluate(
      contents,
      `[...document.querySelectorAll('[aria-label="Ferramentas do guia"] [role="tab"]')].find(item => item.getAttribute('aria-selected') === 'true')?.getAttribute('aria-label') === 'Equipe'`,
    ),
    'A aba ativa do guia não sobreviveu à ida ao Dano e à volta.',
  );

  for (const layout of [
    {width: 1200, shot: screenshotPaths.guide1200},
    {width: 800, shot: screenshotPaths.guide800},
  ]) {
    window.setContentSize(layout.width, 1000);
    await waitFor(contents, `window.innerWidth === ${layout.width}`, `viewport do guia em ${layout.width}px`);
    const overflow = await evaluate(contents, '(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)()');
    check(!overflow, `A tela Guia em ${layout.width}px gerou rolagem horizontal.`);
    await capture(window, layout.shot, '[aria-label="Trainer Card"]');
  }
  window.setContentSize(1440, 1000);
  await waitFor(contents, 'window.innerWidth === 1440', 'retorno ao viewport padrão após o guia');
  console.log('PASS tela Guia: objetivo sugerido, time com explicações, Ver cálculo no Dano e layouts 1200/800');
}

async function exerciseSaveAccountSelection(contents) {
  await evaluate(
    contents,
    `(() => {
      const button = document.querySelector('button[aria-label^="Modpack ativo:"]');
      if (!button) throw new Error('A pastilha do modpack não foi encontrada.');
      button.click();
    })()`,
  );
  await waitFor(
    contents,
    `Boolean(document.querySelector('[role="dialog"] #save-accounts-title'))`,
    'lista de contas no diálogo de captura',
  );

  const initial = await evaluate(
    contents,
    `(() => {
      const dialog = document.querySelector('[role="dialog"]');
      const options = [...(dialog?.querySelectorAll('ul[aria-label="Contas de save disponíveis"] button') || [])];
      const text = dialog?.innerText || '';
      const unavailable = options.find(button => button.textContent.includes('Sem arquivo local de party/PC'));
      const selectable = options.filter(button => !button.disabled && button.getAttribute('aria-pressed') !== 'true');
      return {
        duplicateWarning: text.includes('Há outra entrada com o mesmo nome'),
        newerWarning: text.includes('Há dados mais recentes de outra conta'),
        options: options.length,
        unavailableDisabled: unavailable?.disabled === true,
        selectableCount: selectable.length,
      };
    })()`,
  );
  check(initial.duplicateWarning, 'A conta duplicada com o mesmo nome não foi avisada.');
  check(initial.newerWarning, 'A conta alternativa com party mais recente não foi avisada.');
  check(initial.options === 3 && initial.unavailableDisabled, 'A entrada sem arquivos locais deveria aparecer desabilitada.');
  check(initial.selectableCount === 1, 'Deveria existir exatamente uma conta alternativa selecionável.');

  await evaluate(contents, `window.cobblemonCompanion.test.setAccountBehavior({selectionDelayMs: 300, failSelection: true})`);
  await evaluate(
    contents,
    `(() => {
      const options = [...document.querySelectorAll('ul[aria-label="Contas de save disponíveis"] button')];
      const alternative = options.find(button => !button.disabled && button.getAttribute('aria-pressed') !== 'true');
      if (!alternative) throw new Error('A conta alternativa selecionável não foi encontrada.');
      alternative.click();
    })()`,
  );
  await delay(100);
  check(
    await evaluate(
      contents,
      `([...document.querySelectorAll('[role="dialog"] [role="status"]')].some(node => node.textContent.includes('Salvando a seleção da conta…')))`,
    ),
    'O progresso da seleção não foi anunciado dentro do diálogo.',
  );
  await delay(350);
  const selectionFeedback = await evaluate(contents, `document.body.innerText`);
  check(
    selectionFeedback.includes('Não foi possível selecionar essa conta') ||
      selectionFeedback.includes('Não foi possível selecionar a conta'),
    `A falha de seleção não ficou acessível: ${selectionFeedback}`,
  );
  check(
    await evaluate(
      contents,
      `!document.querySelector('[role="dialog"] [role="status"]')?.textContent.includes('Salvando a seleção da conta…')`,
    ),
    'O estado de progresso persistiu após o erro de seleção.',
  );
  check(
    await evaluate(
      contents,
      `(() => {
        const selected = document.querySelector('[role="dialog"] ul[aria-label="Contas de save disponíveis"] button[aria-pressed="true"]');
        const expected = new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'medium'})
          .format(Date.parse('2001-01-01T10:00:00.000Z'));
        return selected?.textContent.includes(expected) === true;
      })()`,
    ),
    'A conta inicial não foi mantida após a falha de persistência.',
  );

  await evaluate(
    contents,
    `window.cobblemonCompanion.test.setAccountBehavior({selectionDelayMs: 0, failSelection: false, failNextList: true})`,
  );
  await evaluate(
    contents,
    `(() => {
      const options = [...document.querySelectorAll('ul[aria-label="Contas de save disponíveis"] button')];
      const alternative = options.find(button => !button.disabled && button.getAttribute('aria-pressed') !== 'true');
      if (!alternative) throw new Error('A conta alternativa não estava disponível para a falha de reload.');
      alternative.click();
    })()`,
  );
  await waitFor(
    contents,
    `Boolean(document.querySelector('header button[aria-label^="Avisos da captura"]'))`,
    'indicador de aviso no cabeçalho após falha de reload',
  );
  await evaluate(
    contents,
    `(() => {
    if (!document.querySelector('[role="dialog"]')) document.querySelector('button[aria-label^="Modpack ativo:"]')?.click();
    })()`,
  );
  await waitFor(
    contents,
    `Boolean([...document.querySelectorAll('[role="dialog"] [role="alert"]')].some(node => node.textContent.includes('desconhecidos')))`,
    'erro de reload e timestamps desconhecidos anunciados no diálogo',
  );
  check(
    await evaluate(contents, `!document.querySelector('[role="dialog"] ul[aria-label="Contas de save disponíveis"]')`),
    'A UI apresentou metadados antigos como atuais após falha ao atualizar a lista.',
  );

  await evaluate(
    contents,
    `(() => {
    if (!document.querySelector('[role="dialog"]')) document.querySelector('button[aria-label^="Modpack ativo:"]').click();
    })()`,
  );
  await clickButton(contents, 'Atualizar lista de contas');
  await waitFor(
    contents,
    `Boolean(document.querySelector('[role="dialog"] ul[aria-label="Contas de save disponíveis"] button[aria-pressed="true"]'))`,
    'metadados disponibilizados após uma listagem bem-sucedida',
  );
  check(
    await evaluate(
      contents,
      `(() => {
        const selected = document.querySelector('[role="dialog"] ul[aria-label="Contas de save disponíveis"] button[aria-pressed="true"]');
        const expected = new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'medium'})
          .format(Date.parse('2003-01-01T10:00:00.000Z'));
        return selected?.textContent.includes(expected) === true;
      })()`,
    ),
    'A UI não exibiu metadados atuais após o reload.',
  );
  await evaluate(
    contents,
    `(() => {
      const options = [...document.querySelectorAll('ul[aria-label="Contas de save disponíveis"] button')];
      const previousAccount = options.find(button => !button.disabled && button.getAttribute('aria-pressed') !== 'true');
      if (!previousAccount) throw new Error('A conta anterior não estava disponível para seleção após reload.');
      previousAccount.click();
    })()`,
  );
  await waitFor(contents, `!document.querySelector('[role="dialog"]')`, 'fechamento após seleção concluída');
  await evaluate(contents, `document.querySelector('button[aria-label^="Modpack ativo:"]')?.click()`);
  await waitFor(
    contents,
    `(() => {
      const selected = document.querySelector('[role="dialog"] ul[aria-label="Contas de save disponíveis"] button[aria-pressed="true"]');
      const expected = new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'medium'})
        .format(Date.parse('2001-01-01T10:00:00.000Z'));
      return selected?.textContent.includes(expected) === true;
    })()`,
    'atualização do resumo após seleção concluída',
  );
  const successfulSelection = await evaluate(contents, 'window.cobblemonCompanion.listSaveAccounts()');
  const selectedAfterSuccess = successfulSelection.accounts.find((account) => account.isSelected);
  check(selectedAfterSuccess?.partyLastWriteAt === '2001-01-01T10:00:00.000Z', 'A seleção concluída não atualizou a conta configurada.');
  await evaluate(
    contents,
    `[...document.querySelectorAll('[role="dialog"] button')].find(button => button.getAttribute('aria-label') === 'Fechar')?.click()`,
  );
  await waitFor(contents, `!document.querySelector('[role="dialog"]')`, 'fechamento do diálogo após seleção');
  console.log('PASS seleção de conta: fluxo IPC, erros de seleção/reload, metadados desconhecidos e recuperação');
}

async function clickButtonStarting(contents, prefix) {
  await evaluate(
    contents,
    `[...document.querySelectorAll('button')].find(node => node.textContent.trim().startsWith(${JSON.stringify(prefix)})).click()`,
  );
}

async function exerciseMultiModpackSwitch(window) {
  const contents = window.webContents;
  window.setSize(1440, 880);
  await delay(150);

  await navigate(contents, 'Guia');
  await waitFor(
    contents,
    `document.querySelector('button[aria-label^="Modpack ativo:"]')?.textContent.includes('All the Mons') === true`,
    'selo do modpack All the Mons no cabeçalho',
  );
  const initialIconLoaded = await evaluate(
    contents,
    `(() => {
      const img = document.querySelector('button[aria-label^="Modpack ativo:"] img');
      return Boolean(img && img.getAttribute('src')?.startsWith('data:image/png;base64,'));
    })()`,
  );
  check(initialIconLoaded, 'O selo do modpack não exibiu o ícone do perfil ativo.');

  // Abre o diálogo de Captura pelo selo do modpack e troca para Society: Sunlit Cobblemon.
  await evaluate(contents, `document.querySelector('button[aria-label^="Modpack ativo:"]')?.click()`);
  await waitFor(
    contents,
    `Boolean(document.querySelector('[role="dialog"] [aria-label="Perfis configurados"]'))`,
    'seletor de perfil e modpack no diálogo',
  );
  const profileButtons = await evaluate(
    contents,
    `Array.from(document.querySelectorAll('[role="dialog"] [aria-label="Perfis configurados"] button')).map((button) => ({
      text: button.textContent.trim(),
      pressed: button.getAttribute('aria-pressed'),
      hasIcon: Boolean(button.querySelector('img[src^="data:image/png;base64,"]')),
    }))`,
  );
  await delay(400);
  await capture(window, path.join(diagnosticsRoot, 'modpack-dialog.png'), '[role="dialog"]');
  check(profileButtons.length === 2, 'O seletor de perfis não listou os dois perfis sintéticos.');
  check(
    profileButtons.every((item) => item.hasIcon),
    'Os perfis no seletor não exibiram o ícone do modpack.',
  );
  check(
    profileButtons.some((item) => item.text.includes('Society: Sunlit Cobblemon') && item.pressed === 'false'),
    'O perfil Society: Sunlit Cobblemon não apareceu disponível para troca.',
  );

  await evaluate(
    contents,
    `(() => {
      const target = Array.from(document.querySelectorAll('[role="dialog"] [aria-label="Perfis configurados"] button'))
        .find((button) => button.textContent.includes('Society: Sunlit Cobblemon'));
      target?.click();
    })()`,
  );
  await waitFor(contents, `!document.querySelector('[role="dialog"]')`, 'fechamento do diálogo após trocar de modpack');
  await waitFor(
    contents,
    `document.querySelector('button[aria-label^="Modpack ativo:"]')?.textContent.includes('Society: Sunlit Cobblemon') === true`,
    'atualização do selo do cabeçalho para Society: Sunlit Cobblemon',
  );
  await waitFor(
    contents,
    `(() => {
      const modes = Array.from(document.querySelectorAll('[aria-label="Objetivo do guia"] label'))
        .map((node) => node.textContent.trim());
      return modes.includes('Treinadores') && modes.includes('PvE geral') && !modes.includes('Campanha');
    })()`,
    'Trainer Card adaptado para modpack sem campanha fixa (2 modos)',
  );
  await waitFor(
    contents,
    `(() => {
      const card = document.querySelector('section[aria-label="Trainer Card"]');
      return Boolean(card && card.querySelector('input[type="search"]') && !card.textContent.includes('Pika Star'));
    })()`,
    'faixa de treinadores livres sem CAP nem Pika Star',
  );
  const sunlitDockCheck = await evaluate(
    contents,
    `(() => {
      const card = document.querySelector('section[aria-label="Trainer Card"]');
      const text = card?.textContent ?? '';
      return {
        hasTreinoEvs: text.includes('Evoluir e treinar'),
        hasCapLabel: Boolean(card?.querySelector('button[aria-label^="Level cap"]')),
        horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    })()`,
  );
  check(sunlitDockCheck.hasTreinoEvs, 'No perfil Sunlit sem level cap o dock deveria exibir "Evoluir e treinar".');
  check(!sunlitDockCheck.hasCapLabel, 'No perfil Sunlit sem level cap o botão de CAP não deveria aparecer.');
  check(!sunlitDockCheck.horizontalOverflow, 'Houve overflow horizontal no modo Treinadores do perfil Sunlit.');

  await waitFor(
    contents,
    `!document.querySelector('[role="progressbar"][aria-label="Montando o time"]')`,
    'término da montagem inicial do perfil Sunlit',
  );
  await capture(window, path.join(diagnosticsRoot, 'sunlit-trainers-wide.png'), 'section[aria-label="Trainer Card"]');

  // Lista completa dos treinadores abre colada sob a faixa.
  await clickButtonStarting(contents, 'Todos (');
  await waitFor(
    contents,
    `document.querySelector('section[aria-label="Trainer Card"]')?.textContent.includes('Treinadores de Society') === true`,
    'lista completa de treinadores do Sunlit',
  );
  await capture(window, path.join(diagnosticsRoot, 'sunlit-trainers-all.png'), 'section[aria-label="Trainer Card"]');
  await clickButtonStarting(contents, 'Fechar lista');

  // Alterna para PvE geral no perfil Sunlit e confere a perspectiva da equipe.
  await evaluate(
    contents,
    `(() => {
      const target = Array.from(document.querySelectorAll('[aria-label="Objetivo do guia"] label'))
        .find((node) => node.textContent.trim() === 'PvE geral');
      target?.click();
    })()`,
  );
  await waitFor(
    contents,
    `(() => {
      const hero = document.querySelector('[aria-label="Objetivo PvE"]');
      const text = hero?.textContent ?? '';
      return Boolean(hero?.querySelector('ol[aria-label="Sua equipe"]')) &&
        !document.querySelector('[role="progressbar"][aria-label="Montando o time"]') &&
        text.includes('adversários da sua faixa');
    })()`,
    'perspectiva da equipe em PvE geral no perfil Sunlit',
  );
  await capture(window, path.join(diagnosticsRoot, 'sunlit-pve-wide.png'), 'section[aria-label="Trainer Card"]');

  // Confere responsividade estreita (800×900) sem overflow horizontal.
  window.setSize(800, 900);
  await delay(150);
  const narrowOverflow = await evaluate(contents, 'document.documentElement.scrollWidth > document.documentElement.clientWidth');
  check(!narrowOverflow, 'Houve overflow horizontal no perfil Sunlit em 800×900.');
  await capture(window, path.join(diagnosticsRoot, 'sunlit-pve-narrow.png'), 'section[aria-label="Trainer Card"]');
  window.setSize(1440, 880);
  await delay(120);

  // Confere que o Planejador de Dano atualizou a confirmação #1 para Cobblemon 1.5.2+1.20.1 / Showdown 13.
  await navigate(contents, 'Dano');
  await waitFor(
    contents,
    `(() => {
      const text = document.body.textContent ?? '';
      return text.includes('Cobblemon 1.5.2+1.20.1');
    })()`,
    'confirmação #1 do Dano adaptada ao catálogo do Sunlit',
  );

  // Restaura o perfil padrão All the Mons para manter a sequência do harness limpa.
  await evaluate(contents, `document.querySelector('button[aria-label^="Modpack ativo:"]')?.click()`);
  await waitFor(
    contents,
    `Boolean(document.querySelector('[role="dialog"] [aria-label="Perfis configurados"]'))`,
    'diálogo de perfis para restaurar All the Mons',
  );
  await evaluate(
    contents,
    `(() => {
      const target = Array.from(document.querySelectorAll('[role="dialog"] [aria-label="Perfis configurados"] button'))
        .find((button) => button.textContent.includes('All the Mons'));
      target?.click();
    })()`,
  );
  await waitFor(contents, `!document.querySelector('[role="dialog"]')`, 'fechamento após restaurar All the Mons');
  await waitFor(
    contents,
    `document.querySelector('button[aria-label^="Modpack ativo:"]')?.textContent.includes('All the Mons') === true`,
    'restauração do perfil All the Mons',
  );
  console.log('PASS multi-modpack: troca de perfil, ícone, Trainer Card livre, PvE geral, responsivo 800×900 e Dano 1.5.2');
}

async function run() {
  const window = await waitForWindow();
  window.setSize(1440, 1300);
  const contents = window.webContents;
  contents.setBackgroundThrottling(false);
  window.show();
  window.focus();
  check(contents.getURL().startsWith('cobblemon://app/'), 'O harness não abriu o protocolo local seguro.');
  await waitFor(
    contents,
    `Boolean(document.querySelector('nav[aria-label="Vistas"]') && window.cobblemonCompanion?.readPlayerSnapshot && window.cobblemonCompanion?.calculateRealDamage && window.cobblemonCompanion?.test)`,
    'TrainerApp e ponte de teste local',
  );
  const snapshot = await evaluate(contents, 'window.cobblemonCompanion.readPlayerSnapshot()');
  check(
    snapshot.schemaVersion === 2 && snapshot.worldName === 'synthetic-trainer-ui',
    'A ponte retornou outro snapshot em vez da fixture sintética.',
  );
  await exerciseSaveAccountSelection(contents);
  await exerciseCollectionAndDamage(window, snapshot);
  await exerciseDetailContainment(window, snapshot);
  await exerciseSnapshotChanged(contents);
  await exerciseProgressChanged(contents);
  // O app também assina o aviso: o snapshot simulado (hash 'c…') passou a ser o da sessão. Volta à captura da fixture.
  await clickButton(contents, 'Atualizar do save');
  await delay(150);
  await waitFor(
    contents,
    "document.querySelector('[data-testid=\"refresh-snapshot\"]')?.textContent.trim() === 'Atualizar do save'",
    'recarga da fixture depois do snapshot simulado',
  );
  await exerciseGuideContract(contents);
  await exerciseGuideWorkspace(window);
  await exerciseShellScrollLock(window, snapshot);
  await exerciseDemoComparison(contents);
  await exerciseRealDamage(contents);
  await exerciseRefreshInvalidation(window, snapshot);
  await exerciseResponsiveLayout(window, snapshot);
  await exerciseDemoSource(window);
  await exerciseMultiModpackSwitch(window);
  await exerciseErrorScreen(window);
  await exerciseUnhandledRejection(window);
  await exerciseRendererCrash(window);
  console.log('PASS todos os fluxos determinísticos do TrainerApp');
}

async function finish(error) {
  if (error) {
    console.error(`FAIL harness determinístico do TrainerApp: ${safeErrorText(error)}`);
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

const watchdog = setTimeout(() => {
  void finish(new Error('Watchdog do harness determinístico excedido.'));
}, 600_000);
app
  .whenReady()
  .then(run)
  .then(
    () => finish(),
    (error) => finish(error),
  )
  .finally(() => clearTimeout(watchdog));
process.on('uncaughtException', (error) => {
  void finish(error);
});
process.on('unhandledRejection', (error) => {
  void finish(error);
});
