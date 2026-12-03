// Gera manifest.json e o catálogo de compatibilidade de um perfil de modpack
// a partir dos arquivos efetivamente instalados (somente leitura; nada é executado nem enviado).
//
//   node scripts/generate-compat-catalog.mjs --instance <pasta com mods/> [--pack <id>] [--write] [--ruleset-id <id>]
//
// Sem --write, apenas compara com os arquivos versionados e sai com código 1 se houver diferença.
// Use --instance com a pasta do cliente OU do servidor para conferir se os dois têm o mesmo pacote.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {strFromU8, unzipSync} from 'fflate';
import {
  additionBattleKeys,
  canonicalJson,
  classMethodFingerprints,
  compareShowdownEntries,
  compareWithCalc,
  deriveItemsCatalog,
  deriveMovesCatalog,
  deriveSpeciesCatalog,
  formStatus,
  itemStatus,
  moveStatus,
  showdownEntryFingerprints,
  showdownEntryNames,
  showdownMoveFacts,
  speciesFacts,
  speciesSlug,
  speciesStatus,
} from './lib/compat-catalog.mjs';
import {mergeSpecies} from './lib/guide-data.mjs';
import {classifyProviderEntries, collectDirectoryProviders, collectJarProvider, parseJsonBytes, sha256, unzipSelected} from './lib/jar.mjs';
import {DEFAULT_PACK_ID, collectZipDataProviders, findCobblemonJar, readShowdownZip, resolvePackPaths} from './lib/pack-sources.mjs';

const require = createRequire(import.meta.url);
const calc = require('@smogon/calc');
const {damageRolls} = require('../electron/lib/calc-profile.cjs');

/** Texto das mecânicas do calc: um golpe citado pelo nome ali tem tratamento próprio (callbacks de dano). */
function calcMechanicsSource() {
  const directory = path.join(path.dirname(require.resolve('@smogon/calc')), 'mechanics');
  return fs
    .readdirSync(directory)
    .filter((name) => name.endsWith('.js'))
    .map((name) => fs.readFileSync(path.join(directory, name), 'utf8'))
    .join('\n');
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CALC_VERSION = '0.11.0';

function fail(message) {
  console.error(`ERRO: ${message}`);
  process.exit(1);
}

function parseArguments(argv) {
  const options = {write: false, instance: null, rulesetId: null, pack: DEFAULT_PACK_ID};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--write') options.write = true;
    else if (argument === '--instance') options.instance = argv[++index];
    else if (argument === '--pack') options.pack = argv[++index];
    else if (argument === '--ruleset-id') options.rulesetId = argv[++index];
    else fail(`argumento desconhecido: ${argument}`);
  }
  if (!options.instance) fail('informe --instance <pasta que contém mods/>');
  return options;
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const jsonText = (value) => `${JSON.stringify(value, null, 2)}\n`;

function addConflict(conflicts, slug, conflict) {
  if (!Object.hasOwn(conflicts, slug)) conflicts[slug] = [];
  conflicts[slug].push(conflict);
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  const pack = resolvePackPaths(ROOT, options.pack);
  const catalogPath = pack.paths.catalog;
  const manifestPath = path.join(pack.paths.compatDir, 'manifest.json');
  const reviewedPath = path.join(pack.paths.compatDir, 'reviewed-overrides.json');
  const baseMovesPath = pack.generator.baseMoves;

  const instance = path.resolve(options.instance);
  const modsDirectory = path.join(instance, 'mods');
  if (!fs.existsSync(modsDirectory)) fail(`pasta mods/ não encontrada em ${instance}`);

  const reviewed = fs.existsSync(reviewedPath) ? readJson(reviewedPath) : {overrides: []};
  if (!fs.existsSync(baseMovesPath)) fail(`base-moves.json ausente em ${path.relative(ROOT, baseMovesPath)}`);
  const baseMoveIds = new Set(Object.keys(readJson(baseMovesPath).moves));
  const generation = calc.Generations.get(9);

  const jars = fs.readdirSync(modsDirectory).filter((name) => name.endsWith('.jar'));
  const cobblemonJarName = findCobblemonJar(modsDirectory, jars);
  const cobblemonFile = path.join(modsDirectory, cobblemonJarName);
  const cobblemonSha = sha256(fs.readFileSync(cobblemonFile));
  const {bytes: showdownZip} = readShowdownZip(cobblemonFile);
  const showdownSha = sha256(showdownZip);

  let catalog;
  if (fs.existsSync(catalogPath)) {
    catalog = readJson(catalogPath);
    const pins = catalog.ruleset.sourceSha256;
    if (cobblemonSha !== pins.cobblemonJar)
      fail(`o JAR do Cobblemon (${cobblemonSha}) não é o versão fixada no catálogo (${pins.cobblemonJar})`);
    if (showdownSha !== pins.showdownZip) fail('o showdown.zip embutido não corresponde ao fixado no catálogo');
  } else {
    if (!options.write) fail(`catálogo ausente em ${path.relative(ROOT, catalogPath)} (rode com --write)`);
    if (!pack.generator.abilityCatalog || !fs.existsSync(pack.generator.abilityCatalog)) {
      fail('abilityCatalog ausente em pack.json para inicializar novo catálogo');
    }
    const seed = readJson(pack.generator.abilityCatalog);
    catalog = {
      schemaVersion: 2,
      ruleset: {
        id: options.rulesetId ?? pack.descriptor.rulesetId,
        cobblemonVersion: pack.descriptor.cobblemonVersion,
        showdownVersion: pack.descriptor.showdownVersion,
        calcVersion: CALC_VERSION,
        sourceSha256: {
          cobblemonJar: cobblemonSha,
          showdownZip: showdownSha,
          speciesRecords: '',
          moveRecords: '',
          itemRecords: '',
        },
      },
      species: {},
      moves: {},
      items: {},
      abilities: seed.abilities,
      natures: seed.natures,
    };
  }

  const base = unzipSelected(cobblemonFile, (name) => /^data\/cobblemon\/species\/.+\.json$/.test(name));
  const showdownFiles = unzipSync(showdownZip, {
    filter: (entry) => ['data/moves.js', 'data/abilities.js', 'data/items.js', 'sim/battle-actions.js'].includes(entry.name),
  });

  const baseSpeciesJson = {};
  for (const [name, bytes] of Object.entries(base)) {
    if (name.startsWith('data/cobblemon/species/')) baseSpeciesJson[speciesSlug(name)] = parseJsonBytes(bytes, name);
  }

  // Outros provedores de dados: demais JARs ordenados, datapacks ZIP do OpenLoader e pastas de dados.
  const providers = [];
  for (const jar of jars.filter((name) => name !== cobblemonJarName).sort()) {
    const provider = classifyProviderEntries(collectJarProvider(path.join(modsDirectory, jar)), jar);
    if (
      Object.keys(provider.species).length + provider.additions.length > 0 ||
      Object.keys(provider.showdown).length > 0 ||
      provider.battleActions !== null ||
      provider.heldItemOverrides.length > 0
    ) {
      provider.sha256 = sha256(fs.readFileSync(path.join(modsDirectory, jar)));
      providers.push(provider);
    }
  }
  providers.push(...collectZipDataProviders(instance));
  providers.push(...collectDirectoryProviders(instance));

  // Espécies efetivas (base + provedores em ordem).
  // Conflitos fail-closed: duplicata com dados de batalha divergentes dentro de um mesmo provedor,
  // ou `species_additions` alterando chaves de batalha (não mescladas em `mergeSpecies`).
  const effectiveSpecies = mergeSpecies(baseSpeciesJson, providers);
  const conflicts = {};
  for (const provider of providers) {
    for (const [slug, fields] of Object.entries(provider.duplicateConflicts ?? {})) {
      if (!Object.hasOwn(baseSpeciesJson, slug)) continue;
      addConflict(conflicts, slug, {provider: provider.label, kind: 'duplicate-in-provider', fields});
    }
    for (const addition of provider.additions) {
      if (!Object.hasOwn(baseSpeciesJson, addition.target)) continue;
      const fields = additionBattleKeys(addition.json);
      if (fields.length > 0) addConflict(conflicts, addition.target, {provider: provider.label, kind: 'species-addition', fields});
    }
  }
  const enabledByAddition = new Set(
    providers.flatMap((provider) =>
      provider.additions.filter((addition) => addition.json.implemented === true).map((addition) => addition.target),
    ),
  );
  const species = {};
  const formReasons = {};
  for (const slug of Object.keys(baseSpeciesJson).sort()) {
    const facts = speciesFacts(effectiveSpecies[slug]);
    facts.implemented = facts.implemented || enabledByAddition.has(slug);
    const calcSpecies = facts.name ? generation.species.get(calc.toID(facts.name)) : undefined;
    facts.forms = facts.forms.map((form) => ({
      ...form,
      calcMatches: compareWithCalc(form, generation.species.get(calc.toID(form.name))).matches,
    }));
    species[slug] = {facts, calcMatches: compareWithCalc(facts, calcSpecies).matches, conflicts: conflicts[slug] ?? []};
  }

  // Confere que todas as habilidades do catálogo existem no Showdown embutido deste modpack.
  const baseAbilityEntries = showdownEntryFingerprints(strFromU8(showdownFiles['data/abilities.js']), 'Abilities');
  for (const key of Object.keys(catalog.abilities)) {
    const id = key.replace(/^cobblemon:/, '');
    if (!Object.hasOwn(baseAbilityEntries, id)) fail(`habilidade do catálogo ausente no Showdown do modpack: ${key}`);
  }

  // Regras do Showdown (golpes e habilidades) comparadas entre provedores. Golpes: lista-base revisada + candidatos derivados.
  const moveFacts = showdownMoveFacts(strFromU8(showdownFiles['data/moves.js']));
  const calcHasMove = (facts) => Boolean(facts.name && generation.moves.get(calc.toID(facts.name)));
  const calcSource = calcMechanicsSource();
  const moveCalcContext = (facts) => {
    const has = calcHasMove(facts);
    return {
      calcHasMove: has,
      calcNamesMove: Boolean(facts.name) && (calcSource.includes(`'${facts.name}'`) || calcSource.includes(`"${facts.name}"`)),
      calcDamageProbe: has
        ? damageRolls(new calc.Pokemon(9, 'Mew', {level: 50}), new calc.Pokemon(9, 'Mew', {level: 50}), facts.name)[15]
        : null,
    };
  };
  for (const id of baseMoveIds) {
    if (!moveFacts[id] || !calcHasMove(moveFacts[id])) fail(`golpe-base ausente no calc: ${id}`);
  }
  const candidateMoveIds = Object.keys(moveFacts).filter(
    (id) =>
      !baseMoveIds.has(id) &&
      moveStatus(moveFacts[id], {isBase: false, packDiffers: false, ...moveCalcContext(moveFacts[id])}).status === 'derived',
  );
  const packDiffersMoves = new Set();
  const showdown = {};
  const unreviewed = [];
  const packDiffersItems = new Set();
  const DAMAGE_METHODS = ['getDamage', 'modifyDamage', 'getSpreadDamage', 'hitStepTypeImmunity'];
  const SHOWDOWN_EXPORTS = {moves: 'Moves', abilities: 'Abilities', items: 'Items'};
  const recordComparison = (kind, provider, file, result, reviewedIds, compared) =>
    showdown[kind].push({
      provider: provider.label,
      file,
      sha256: provider.sha256 ?? null,
      compared,
      identical: result.identical.length,
      different: result.different,
      missing: result.missing,
      reviewed: reviewedIds,
    });
  for (const kind of ['moves', 'abilities', 'items']) {
    const exportName = SHOWDOWN_EXPORTS[kind];
    const baseEntries = showdownEntryFingerprints(strFromU8(showdownFiles[`data/${kind}.js`]), exportName);
    let ids;
    if (kind === 'moves') ids = [...baseMoveIds, ...candidateMoveIds].sort();
    else if (kind === 'items') ids = Object.keys(baseEntries).sort();
    else
      ids = Object.keys(catalog[kind])
        .filter((key) => key.startsWith('cobblemon:'))
        .map((key) => key.slice('cobblemon:'.length))
        .sort();
    showdown[kind] = [];
    for (const provider of providers) {
      for (const entry of provider.showdown[kind] ?? []) {
        let otherEntries;
        try {
          otherEntries = showdownEntryFingerprints(entry.source, exportName);
        } catch (error) {
          fail(`${provider.label}:${entry.file} não declara ${exportName} (${error.message})`);
        }
        const result = compareShowdownEntries(baseEntries, otherEntries, ids);
        const reviewedIds = [];
        for (const id of result.different) {
          if (kind === 'items') {
            packDiffersItems.add(id);
            continue;
          }
          if (kind === 'moves' && !baseMoveIds.has(id)) {
            packDiffersMoves.add(id);
            continue;
          }
          const decision = reviewed.overrides.find((item) => item.kind === kind && item.id === id && item.provider === provider.label);
          if (decision) reviewedIds.push(id);
          else unreviewed.push(`${kind}:${id} (${provider.label})`);
        }
        recordComparison(kind, provider, entry.file, result, reviewedIds, ids.length);
      }
    }
  }

  // Trava: outro provedor não pode alterar, sem revisão, os métodos do Showdown que calculam o dano.
  const baseMethods = classMethodFingerprints(strFromU8(showdownFiles['sim/battle-actions.js']));
  showdown['battle-actions'] = [];
  for (const provider of providers.filter((candidate) => candidate.battleActions !== null)) {
    const result = compareShowdownEntries(baseMethods, classMethodFingerprints(provider.battleActions), DAMAGE_METHODS);
    const reviewedIds = [];
    for (const id of result.different) {
      const decision = reviewed.overrides.find(
        (item) => item.kind === 'battle-actions' && item.id === id && item.provider === provider.label,
      );
      if (decision) reviewedIds.push(id);
      else unreviewed.push(`battle-actions:${id} (${provider.label})`);
    }
    recordComparison('battle-actions', provider, 'battle-actions.js', result, reviewedIds, DAMAGE_METHODS.length);
  }
  if (unreviewed.length > 0) {
    fail(
      `outro provedor altera regras do Showdown do catálogo sem revisão registrada em data/compat/reviewed-overrides.json:\n  ${unreviewed.join('\n  ')}`,
    );
  }

  // Itens segurados: nome do Showdown base, conhecido pelo calc e sem redefinição por outro pacote.
  const itemNames = showdownEntryNames(strFromU8(showdownFiles['data/items.js']), 'Items');
  const heldOverrides = new Set(providers.flatMap((provider) => provider.heldItemOverrides));
  const items = {};
  const itemReasons = {};
  for (const id of Object.keys(itemNames).sort()) {
    const name = itemNames[id];
    const verdict = itemStatus({
      name,
      calcHasItem: Boolean(name && generation.items.get(calc.toID(name))),
      packDiffers: packDiffersItems.has(id) || heldOverrides.has(id),
    });
    items[id] = {name, ...verdict};
    if (verdict.status === 'excluded') itemReasons[verdict.reason] = (itemReasons[verdict.reason] ?? 0) + 1;
  }

  const moves = {};
  const moveReasons = {};
  for (const [id, facts] of Object.entries(moveFacts)) {
    if (facts.category !== 'Physical' && facts.category !== 'Special') continue;
    const verdict = moveStatus(facts, {
      isBase: baseMoveIds.has(id),
      packDiffers: packDiffersMoves.has(id),
      ...moveCalcContext(facts),
    });
    moves[id] = {...facts, ...verdict};
    if (verdict.status === 'excluded') moveReasons[verdict.reason] = (moveReasons[verdict.reason] ?? 0) + 1;
  }

  const manifest = {
    schemaVersion: 1,
    sources: {
      cobblemonJar: {file: cobblemonJarName, sha256: cobblemonSha},
      showdownZip: {sha256: showdownSha},
      calc: {version: catalog.ruleset.calcVersion, generation: 9},
      providers: providers.map((provider) => ({
        provider: provider.label,
        sha256: provider.sha256 ?? null,
        speciesFiles: Object.keys(provider.species).length,
        speciesAdditions: provider.additions.length,
        showdown: Object.keys(provider.showdown),
      })),
    },
    species,
    moves,
    items,
    showdown,
  };

  // Catálogo derivado.
  const supportedAbilityIds = new Set(Object.keys(catalog.abilities).filter((key) => key.startsWith('cobblemon:')));
  const derivedSpecies = deriveSpeciesCatalog(species, supportedAbilityIds);
  const nextCatalog = structuredClone(catalog);
  nextCatalog.species = derivedSpecies;
  nextCatalog.ruleset.sourceSha256.speciesRecords = sha256(canonicalJson(species));
  nextCatalog.moves = deriveMovesCatalog(moves);
  nextCatalog.ruleset.sourceSha256.moveRecords = sha256(canonicalJson(moves));
  nextCatalog.items = deriveItemsCatalog(items);
  nextCatalog.ruleset.sourceSha256.itemRecords = sha256(canonicalJson(items));
  if (options.rulesetId) nextCatalog.ruleset.id = options.rulesetId;

  const previous = new Set(Object.keys(catalog.species));
  const next = new Set(Object.keys(derivedSpecies));
  const added = [...next].filter((id) => !previous.has(id));
  const removed = [...previous].filter((id) => !next.has(id));
  const reasons = {};
  for (const entry of Object.values(species)) {
    const verdict = speciesStatus(entry, supportedAbilityIds);
    if (verdict.status === 'excluded') reasons[verdict.reason] = (reasons[verdict.reason] ?? 0) + 1;
    else {
      for (const form of entry.facts.forms) {
        const formVerdict = formStatus(form, supportedAbilityIds);
        if (formVerdict.status === 'excluded') formReasons[formVerdict.reason] = (formReasons[formVerdict.reason] ?? 0) + 1;
      }
    }
  }
  console.log(
    JSON.stringify(
      {
        pack: options.pack,
        especiesNoJar: Object.keys(species).length,
        golpesBase: baseMoveIds.size,
        golpesDerivados: Object.values(moves).filter((entry) => entry.status === 'derived').length,
        motivosDeExclusaoDeGolpes: moveReasons,
        itensDerivados: Object.values(items).filter((entry) => entry.status === 'derived').length,
        motivosDeExclusaoDeItens: itemReasons,
        catalogoAnterior: previous.size,
        catalogoNovo: next.size,
        adicionadas: added.length,
        removidas: removed,
        motivosDeExclusao: reasons,
        formasNoCatalogo: Object.values(derivedSpecies).reduce((sum, entry) => sum + Object.keys(entry.forms).length, 0),
        motivosDeExclusaoDeFormas: formReasons,
        provedoresRelevantes: providers.map((provider) => provider.label),
        conflitosDeEspecie: Object.keys(conflicts),
      },
      null,
      2,
    ),
  );

  const outputs = [
    [manifestPath, jsonText(manifest)],
    [catalogPath, jsonText(nextCatalog)],
  ];
  if (options.write) {
    fs.mkdirSync(path.dirname(manifestPath), {recursive: true});
    fs.mkdirSync(path.dirname(catalogPath), {recursive: true});
    for (const [file, text] of outputs) fs.writeFileSync(file, text);
    console.log('Arquivos gravados.');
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
