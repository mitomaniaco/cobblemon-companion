// Gera {learnsets,evolutions,forms,trainers,series,campaign,advancements,artwork-sources,texts}.json de um perfil
// a partir dos arquivos instalados (somente leitura).
//
//   node scripts/generate-guide-data.mjs --instance <pasta com mods/> [--pack <id>] [--write]
//
// Sem --write, apenas compara com os arquivos versionados e sai com código 1 se houver diferença.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {strFromU8, unzipSync} from 'fflate';
import {showdownMoveFacts} from './lib/compat-catalog.mjs';
import {loadMergedSpecies} from './lib/game-species.mjs';
import {
  deriveAdvancements,
  deriveArtworkSources,
  deriveCampaign,
  deriveEvYield,
  deriveEvolutions,
  deriveForms,
  deriveLearnset,
  deriveMoveEffects,
  deriveSeries,
  deriveTexts,
  deriveTrainer,
} from './lib/guide-data.mjs';
import {parseJsonBytes, sha256, unzipSelected} from './lib/jar.mjs';
import {DEFAULT_PACK_ID, discoverOpenLoaderDataZips, findCobblemonJar, readShowdownZip, resolvePackPaths} from './lib/pack-sources.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRAINER_ENTRY = /^data\/[^/]+\/trainers\/[^/]+\.json$/;
const RCT_ENTRY = /^data\/[^/]+\/(?:trainers\/[^/]+|series\/[^/]+|mobs\/trainers\/[^/]+\/[^/]+|advancements?\/trainers\/[^/]+)\.json$/;

function fail(message) {
  console.error(`ERRO: ${message}`);
  process.exit(1);
}

function parseArguments(argv) {
  const options = {write: false, instance: null, pack: DEFAULT_PACK_ID};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--write') options.write = true;
    else if (argument === '--instance') options.instance = argv[++index];
    else if (argument === '--pack') options.pack = argv[++index];
    else fail(`argumento desconhecido: ${argument}`);
  }
  if (!options.instance) fail('informe --instance <pasta que contém mods/>');
  return options;
}

function walkFiles(directory) {
  return fs
    .readdirSync(directory, {withFileTypes: true})
    .flatMap((entry) => (entry.isDirectory() ? walkFiles(path.join(directory, entry.name)) : [path.join(directory, entry.name)]));
}

/** initialLevelCap/relativeLevelCap de config/rctmod-server.toml (padrões do mod quando a série não define). */
function readLevelCapConfig(instance, candidatePaths) {
  const file = candidatePaths.map((relative) => path.join(instance, relative)).find((candidate) => fs.existsSync(candidate));
  if (!file) fail(`${candidatePaths.join(' ou ')} não encontrado (necessário para o level cap)`);
  const text = fs.readFileSync(file, 'utf8');
  const read = (key) => {
    const match = text.match(new RegExp(`^\\s*${key}\\s*=\\s*(-?\\d+)`, 'm'));
    if (!match) fail(`${key} ausente em ${path.relative(instance, file)}`);
    return Number(match[1]);
  };
  return {initialLevelCap: read('initialLevelCap'), relativeLevelCap: read('relativeLevelCap')};
}

function isDisabledByForgeCondition(json) {
  return Array.isArray(json?.['forge:conditions']) && json['forge:conditions'].some((condition) => condition?.type === 'forge:false');
}

const jsonText = (value) => `${JSON.stringify(value, null, 2)}\n`;

function main() {
  const options = parseArguments(process.argv.slice(2));
  const pack = resolvePackPaths(ROOT, options.pack);
  const manifestPath = path.join(pack.paths.compatDir, 'manifest.json');
  const outputDirectory = pack.paths.guideDir;

  const instance = path.resolve(options.instance);
  const modsDirectory = path.join(instance, 'mods');
  if (!fs.existsSync(modsDirectory)) fail(`pasta mods/ não encontrada em ${instance}`);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const slugs = Object.keys(manifest.species).sort();
  const jars = fs.readdirSync(modsDirectory).filter((name) => name.endsWith('.jar'));
  const species = loadMergedSpecies({instance, modsDirectory, jars, pinnedCobblemonSha256: manifest.sources.cobblemonJar.sha256});

  const learnsets = {};
  const evolutions = {};
  const forms = {};
  const evYields = {};
  for (const slug of slugs) {
    if (!Object.hasOwn(species, slug)) fail(`espécie do manifesto ausente nos dados do jogo: ${slug}`);
    learnsets[slug] = deriveLearnset(species[slug].moves);
    evolutions[slug] = deriveEvolutions(species[slug].evolutions, species);
    evYields[slug] = deriveEvYield(species[slug]);
    const derived = deriveForms(species[slug], species);
    if (Object.keys(derived).length > 0) forms[slug] = derived;
  }

  // Arquivos do RCT: JARs com "rct" no nome, datapacks ZIP do OpenLoader, e kubejs/data/ por último.
  const rctFiles = new Map();
  for (const jar of jars.filter((name) => /rct/i.test(name)).sort()) {
    const file = path.join(modsDirectory, jar);
    const jarSha = sha256(fs.readFileSync(file));
    for (const [name, bytes] of Object.entries(unzipSelected(file, (entry) => RCT_ENTRY.test(entry)))) {
      rctFiles.set(name, {bytes, origin: jar, sha256: jarSha});
    }
  }
  for (const zip of discoverOpenLoaderDataZips(instance)) {
    for (const [name, bytes] of Object.entries(unzipSelected(zip.file, (entry) => RCT_ENTRY.test(entry)))) {
      rctFiles.set(name, {bytes, origin: zip.label, sha256: zip.sha256});
    }
  }
  const kubejsRoot = path.join(instance, 'kubejs/data');
  if (fs.existsSync(kubejsRoot)) {
    for (const file of walkFiles(kubejsRoot)) {
      const name = `data/${path.relative(kubejsRoot, file).split(path.sep).join('/')}`;
      if (!RCT_ENTRY.test(name)) continue;
      const bytes = fs.readFileSync(file);
      rctFiles.set(name, {bytes, origin: 'kubejs/data', sha256: sha256(bytes)});
    }
  }

  const seriesParts = {namespace: null, seriesMeta: {}, mobs: {}, groups: {}, trainerIds: []};
  const trainerFiles = [];
  const advancementFiles = [];
  for (const [name, entry] of [...rctFiles].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const parts = name.split('/');
    const base = path.basename(name, '.json');
    if (TRAINER_ENTRY.test(name)) {
      seriesParts.trainerIds.push(base);
      trainerFiles.push([name, entry]);
      continue;
    }
    if (parts[2] === 'advancement' || parts[2] === 'advancements') {
      advancementFiles.push({namespace: parts[1], name: base, json: parseJsonBytes(entry.bytes, `${entry.origin}:${name}`)});
      continue;
    }
    seriesParts.namespace = parts[1];
    const json = parseJsonBytes(entry.bytes, `${entry.origin}:${name}`);
    if (isDisabledByForgeCondition(json)) {
      if (parts.length === 6) delete seriesParts.mobs[base];
      continue;
    }
    if (parts[2] === 'series') seriesParts.seriesMeta[base] = json;
    else if (parts[4] === 'groups') seriesParts.groups[base] = json;
    else if (parts.length === 6) seriesParts.mobs[base] = json;
  }
  const trainers = trainerFiles.map(([name, entry]) => {
    const base = path.basename(name, '.json');
    return deriveTrainer(parseJsonBytes(entry.bytes, `${entry.origin}:${name}`), {
      id: `${name.split('/')[1]}:${base}`,
      jar: entry.origin,
      sha256: entry.sha256,
      file: name,
      mob: seriesParts.mobs[base] ?? null,
      species,
    });
  });
  const series = Object.keys(seriesParts.seriesMeta).length > 0 ? deriveSeries(seriesParts) : {};
  if (trainers.length === 0) fail('nenhum treinador do RCT encontrado (JARs com "rct" no nome e data/<ns>/trainers/*.json)');
  trainers.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const cobblemonJar = findCobblemonJar(modsDirectory, jars);
  const cobblemonJarPath = path.join(modsDirectory, cobblemonJar);
  const langBytes = unzipSelected(cobblemonJarPath, (name) => name === 'assets/cobblemon/lang/pt_br.json')[
    'assets/cobblemon/lang/pt_br.json'
  ];
  if (!langBytes) fail('pt_br.json ausente no JAR do Cobblemon');
  const {bytes: showdownZip} = readShowdownZip(cobblemonJarPath);
  const movesJs = unzipSync(showdownZip, {filter: (entry) => entry.name === 'data/moves.js'})['data/moves.js'];
  if (!movesJs) fail('data/moves.js ausente no showdown.zip do Cobblemon');
  const moveFacts = showdownMoveFacts(strFromU8(movesJs), {
    extraKeys: ['pp', 'accuracy', 'status', 'volatileStatus', 'priority', 'critRatio'],
    literalKeys: ['secondary', 'secondaries', 'boosts', 'self', 'drain'],
  });
  const movePp = Object.fromEntries(Object.entries(moveFacts).map(([id, facts]) => [id, typeof facts.pp === 'number' ? facts.pp : null]));
  const moveAccuracy = Object.fromEntries(
    Object.entries(moveFacts).map(([id, facts]) => [id, typeof facts.accuracy === 'number' ? facts.accuracy : null]),
  );
  const moveEffects = Object.fromEntries(
    Object.entries(moveFacts)
      .map(([id, facts]) => [id, deriveMoveEffects(facts)])
      .filter(([, effects]) => effects.length > 0),
  );

  const hasCampaignSeries = Object.keys(series).length > 0;
  const levelCapConfig =
    hasCampaignSeries || pack.generator.requireLevelCapConfig ? readLevelCapConfig(instance, pack.generator.rctServerConfig) : null;

  const outputs = [
    ['learnsets.json', jsonText(learnsets)],
    ['ev-yields.json', jsonText(evYields)],
    ['evolutions.json', jsonText(evolutions)],
    ['forms.json', jsonText(forms)],
    ['trainers.json', jsonText(trainers)],
    ['series.json', jsonText(series)],
    ['campaign.json', jsonText(hasCampaignSeries ? deriveCampaign({series, trainers, levelCapConfig}) : {})],
    ['advancements.json', jsonText(deriveAdvancements(advancementFiles))],
    ['artwork-sources.json', jsonText(deriveArtworkSources(species, slugs, trainers))],
    ['texts.json', jsonText(deriveTexts({lang: parseJsonBytes(langBytes, 'pt_br.json'), movePp, moveAccuracy, moveEffects}))],
  ].map(([name, text]) => [path.join(outputDirectory, name), text]);

  if (options.write) {
    fs.mkdirSync(outputDirectory, {recursive: true});
    for (const [file, text] of outputs) fs.writeFileSync(file, text);
    console.log(`Arquivos gravados (${options.pack}): ${slugs.length} espécies, ${trainers.length} treinadores.`);
    return;
  }
  const stale = outputs
    .filter(([file, text]) => !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text)
    .map(([file]) => path.relative(ROOT, file));
  if (stale.length > 0) fail(`arquivos versionados diferem do gerado: ${stale.join(', ')} (rode com --write)`);
  console.log('Arquivos versionados coincidem com a geração.');
}

try {
  main();
} catch (error) {
  fail(error.message);
}
