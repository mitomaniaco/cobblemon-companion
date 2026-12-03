'use strict';

const zlib = require('node:zlib');
const {parseNbt} = require('./lib/nbt.cjs');
const {
  MAX_CONFIG_BYTES,
  MAX_PROPERTIES_BYTES,
  PlayerImportError,
  locateSaveSource,
  readStableSource,
  sameObservation,
} = require('./lib/save-source.cjs');

const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const MAX_NBT_BYTES = 16 * 1024 * 1024;
const MAX_INDIVIDUALS = 10_000;
const MAX_PC_BOXES = 512;
const MAX_EQUIPPED_MOVES = 4;
const MAX_LEARNED_MOVES = 128;
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024;
const MAX_SOURCE_ID_LENGTH = 256;
const SOURCE_ID_PATTERN = /^(?:[a-z0-9_.-]+:)?[a-z0-9/._-]+$/;

/** Fallback para ENOENT sem fonte conhecida: não nomeia fonte alguma. */
const GENERIC_SOURCE_MISSING =
  'Não foi possível localizar um arquivo necessário do save. Confirme que o servidor já salvou o jogo e tente novamente.';

function fail(code, message, source) {
  throw new PlayerImportError(code, message, source);
}

function sourceLabel(kind) {
  if (kind === 'party') return 'party';
  if (kind === 'pc') return 'PC';
  if (kind === 'server.properties') return 'server.properties';
  return 'configuração local';
}

function parseBoundedNbt(bytes, kind) {
  try {
    const input = bytes[0] === 0x1f && bytes[1] === 0x8b ? zlib.gunzipSync(bytes, {maxOutputLength: MAX_NBT_BYTES}) : bytes;
    if (input.length > MAX_NBT_BYTES)
      fail('ERR_IMPORT_TOO_LARGE', `Os dados de ${sourceLabel(kind)} excedem o limite seguro após descompressão.`);
    const value = parseNbt(input);
    if (!value || typeof value !== 'object' || Array.isArray(value))
      fail('ERR_IMPORT_NBT', `Os dados de ${sourceLabel(kind)} têm estrutura NBT inválida.`);
    return value;
  } catch (error) {
    if (error instanceof PlayerImportError) throw error;
    if (error?.code === 'ERR_BUFFER_TOO_LARGE') {
      fail('ERR_IMPORT_TOO_LARGE', `Os dados de ${sourceLabel(kind)} excedem o limite seguro após descompressão.`);
    }
    // Um .dat válido é gzip (1f 8b) ou NBT cru começando por TAG_Compound (0x0a); qualquer outro primeiro byte é cabeçalho danificado.
    if (!(bytes[0] === 0x1f && bytes[1] === 0x8b) && bytes[0] !== 0x0a) {
      fail(
        'ERR_IMPORT_NBT',
        `O cabeçalho do arquivo de ${sourceLabel(kind)} está corrompido (não é gzip nem NBT). Restaure o backup (.dat.old) ou corrija o arquivo com o servidor parado.`,
      );
    }
    fail('ERR_IMPORT_NBT', `Não foi possível interpretar os dados NBT de ${sourceLabel(kind)}.`);
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sourceId(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_SOURCE_ID_LENGTH) return null;
  return SOURCE_ID_PATTERN.test(value) ? value : null;
}

function formatUuid(value) {
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    value.some((part) => !Number.isInteger(part) || part < -0x80000000 || part > 0xffffffff)
  ) {
    fail('ERR_IMPORT_IDENTITY', 'Um indivíduo da party/PC tem UUID ausente ou inválido; snapshot recusado.');
  }
  const hex = value.map((part) => (part >>> 0).toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function addUnknown(counts, key) {
  counts[key] = (counts[key] || 0) + 1;
}

function nonNegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function normalizeMoves(value, field, maxLength, unknownCounts) {
  if (value === undefined || value === null) {
    addUnknown(unknownCounts, field);
    return {moves: [], known: false};
  }
  if (!Array.isArray(value)) fail('ERR_IMPORT_MOVES', `O campo ${field} tem estrutura inválida; snapshot recusado.`);
  if (value.length > maxLength) fail('ERR_IMPORT_LIMIT', `O campo ${field} excede o limite seguro de golpes.`);
  const moves = value.map((move) => {
    if (!isRecord(move)) fail('ERR_IMPORT_MOVES', `O campo ${field} contém um golpe inválido; snapshot recusado.`);
    const id = sourceId(move.MoveName);
    if (!id) fail('ERR_IMPORT_MOVES', `O campo ${field} contém golpe sem identificador; snapshot recusado.`);
    const ppUps = nonNegativeInteger(move.RaisedPPStages);
    if (ppUps === null) addUnknown(unknownCounts, `${field}PpUps`);
    if (field === 'equippedMoves') {
      const pp = nonNegativeInteger(move.MovePP);
      if (pp === null) addUnknown(unknownCounts, 'movePp');
      return {id, pp, ppUps};
    }
    return {id, ppUps};
  });
  return {moves, known: true};
}

const STAT_FIELDS = [
  ['cobblemon:hp', 'hp'],
  ['cobblemon:attack', 'atk'],
  ['cobblemon:defence', 'def'],
  ['cobblemon:special_attack', 'spa'],
  ['cobblemon:special_defence', 'spd'],
  ['cobblemon:speed', 'spe'],
];
const STAT_FIELD_NAMES = new Set(STAT_FIELDS.map(([name]) => name));
const LEGACY_STAT_FIELDS = [
  ['hp', 'hp'],
  ['attack', 'atk'],
  ['defence', 'def'],
  ['special_attack', 'spa'],
  ['special_defence', 'spd'],
  ['speed', 'spe'],
];
const LEGACY_STAT_FIELD_NAMES = new Set(LEGACY_STAT_FIELDS.map(([name]) => name));
const LEGACY_COBBLEMON_15_VERSION = /^1\.5(?:\.|$)/;
const LEGACY_FLAG_ASPECT_KEY = /^[a-z][a-z0-9_]*$/;
const INVALID_STATS_MESSAGE = 'IVs/EVs têm dados inválidos ou formato não suportado; snapshot recusado.';

/** Cobblemon 1.5.x grava `CobblemonVersion: "1.5.x"`, IVs/EVs planos sem prefixo `cobblemon:` e sem HyperTrained. */
function isLegacyCobblemon15(value) {
  return typeof value.CobblemonVersion === 'string' && LEGACY_COBBLEMON_15_VERSION.test(value.CobblemonVersion.trim());
}

function normalizeBattleStats(value, location, unknownCounts) {
  const nbtRoot = location.container === 'party' ? `Slot${location.slot}` : `Box${location.box}.Slot${location.slot}`;
  const provenance = (nbtPath) => ({sourceKind: location.container, nbtPath});
  const known = (factValue, nbtPath) => ({state: 'known', value: factValue, provenance: provenance(nbtPath)});
  const unknown = (group, nbtPath) => {
    addUnknown(unknownCounts, group);
    return {state: 'unknown', reason: 'not-captured', provenance: provenance(nbtPath)};
  };
  const invalid = () => fail('ERR_IMPORT_STATS', INVALID_STATS_MESSAGE);
  const validateMap = (map, allowedNames) => {
    if (!isRecord(map) || Object.keys(map).some((name) => !allowedNames.has(name))) invalid();
    return map;
  };

  const readGroup = (map, fields, group, rootPath, max, missingMode = 'unknown') => {
    const facts = {};
    for (const [nbtName, stat] of fields) {
      const nbtPath = `${rootPath}.${nbtName}`;
      if (map === undefined || !Object.hasOwn(map, nbtName)) {
        if (map !== undefined && missingMode === 'known-null') facts[stat] = known(null, nbtPath);
        else if (map !== undefined && missingMode === 'known-zero') facts[stat] = known(0, nbtPath);
        else facts[stat] = unknown(group, nbtPath);
        continue;
      }
      const factValue = map[nbtName];
      if (typeof factValue !== 'number' || !Number.isSafeInteger(factValue) || factValue < 0 || factValue > max) invalid();
      facts[stat] = known(factValue, nbtPath);
    }
    return facts;
  };

  // No Cobblemon 1.5.x, IVs e EVs são compostos planos sem namespace (`hp`, `attack`...) e `PokemonStats` omite
  // valores iguais ao padrão (`defaultValue = 0`). Hyper Training não existe nessa versão (`hyperTrainedIvs = null`).
  if (isLegacyCobblemon15(value)) {
    const legacyIvMap = value.IVs === undefined ? undefined : validateMap(value.IVs, LEGACY_STAT_FIELD_NAMES);
    const legacyEvMap = value.EVs === undefined ? undefined : validateMap(value.EVs, LEGACY_STAT_FIELD_NAMES);
    const ivs = readGroup(legacyIvMap, LEGACY_STAT_FIELDS, 'ivs', `${nbtRoot}.IVs`, 31, 'known-zero');
    const hyperTrainedIvs = {};
    for (const [nbtName, stat] of LEGACY_STAT_FIELDS) {
      const nbtPath = `${nbtRoot}.IVs.${nbtName}`;
      hyperTrainedIvs[stat] = legacyIvMap !== undefined ? known(null, nbtPath) : unknown('hyperTrainedIvs', nbtPath);
    }
    const evs = readGroup(legacyEvMap, LEGACY_STAT_FIELDS, 'evs', `${nbtRoot}.EVs`, 252, 'known-zero');
    const knownEvTotal = Object.values(evs)
      .filter((fact) => fact.state === 'known')
      .reduce((total, fact) => total + fact.value, 0);
    if (knownEvTotal > 510) invalid();
    return {ivs, hyperTrainedIvs, evs};
  }

  let baseMap;
  let hyperTrainedMap;
  if (value.IVs !== undefined) {
    if (!isRecord(value.IVs) || Object.keys(value.IVs).some((name) => name !== 'Base' && name !== 'HyperTrained')) invalid();
    if (value.IVs.Base !== undefined) baseMap = validateMap(value.IVs.Base, STAT_FIELD_NAMES);
    if (value.IVs.HyperTrained !== undefined) hyperTrainedMap = validateMap(value.IVs.HyperTrained, STAT_FIELD_NAMES);
  }

  let evMap;
  if (value.EVs !== undefined) evMap = validateMap(value.EVs, STAT_FIELD_NAMES);

  const ivs = readGroup(baseMap, STAT_FIELDS, 'ivs', `${nbtRoot}.IVs.Base`, 31, 'unknown');
  const hyperTrainedIvs = readGroup(hyperTrainedMap, STAT_FIELDS, 'hyperTrainedIvs', `${nbtRoot}.IVs.HyperTrained`, 31, 'known-null');
  const evs = readGroup(evMap, STAT_FIELDS, 'evs', `${nbtRoot}.EVs`, 252, 'unknown');
  const knownEvTotal = Object.values(evs)
    .filter((fact) => fact.state === 'known')
    .reduce((total, fact) => total + fact.value, 0);
  if (knownEvTotal > 510) invalid();
  return {ivs, hyperTrainedIvs, evs};
}

function occupiedIndividual(value) {
  if (value === undefined || value === null) return false;
  if (!isRecord(value)) fail('ERR_IMPORT_SLOT', 'Um slot da party/PC tem estrutura inválida; snapshot recusado.');
  if (Object.keys(value).length === 0) return false;
  return true;
}

/** `Shiny` é um byte (1 = shiny, 0 = normal); qualquer outro valor ou ausência é desconhecido (null), nunca presumido como normal. */
function shinyOf(value) {
  return value === 1 ? true : value === 0 ? false : null;
}

/**
 * Aspectos de forma gravados em `Features` (1.6+): cada feature de bandeira (`{<nome>: 1b, "cobblemon:feature_id": ...}`,
 * como galarian, alolan, hisuian, paldean ou punk_form) vale o aspecto de mesmo nome. No Cobblemon 1.5.x não há lista
 * `Features`: flags de aspecto em minúsculas (`alolan: 1b`...) ficam na raiz do NBT do Pokémon.
 */
function aspectsOf(value) {
  if (Array.isArray(value.Features)) {
    const aspects = [];
    for (const feature of value.Features) {
      if (!isRecord(feature)) continue;
      for (const [key, flag] of Object.entries(feature)) {
        if (key === 'cobblemon:feature_id' || flag !== 1) continue;
        if (!aspects.includes(key)) aspects.push(key);
      }
    }
    return aspects;
  }
  if (value.Features === undefined && isLegacyCobblemon15(value)) {
    const aspects = [];
    for (const [key, flag] of Object.entries(value)) {
      if (flag === 1 && LEGACY_FLAG_ASPECT_KEY.test(key)) aspects.push(key);
    }
    return aspects;
  }
  return null;
}

function collectSlot(value, location, output, seenUuids, unknownCounts) {
  if (!occupiedIndividual(value)) return;
  if (output.length >= MAX_INDIVIDUALS) fail('ERR_IMPORT_LIMIT', 'A quantidade de indivíduos excede o limite seguro de importação.');
  const speciesId = sourceId(value.Species);
  if (!speciesId) fail('ERR_IMPORT_IDENTITY', 'Um slot ocupado não tem speciesId válido; snapshot recusado.');
  const uuid = formatUuid(value.UUID);
  if (seenUuids.has(uuid)) fail('ERR_IMPORT_DUPLICATE_UUID', 'UUID repetido entre party e PC; snapshot recusado como inconsistente.');
  seenUuids.add(uuid);

  const formId = sourceId(value.FormId) || 'unknown';
  if (formId === 'unknown') addUnknown(unknownCounts, 'formId');
  const shiny = shinyOf(value.Shiny);
  if (shiny === null) addUnknown(unknownCounts, 'shiny');
  const aspects = aspectsOf(value);
  if (aspects === null) addUnknown(unknownCounts, 'aspects');
  const level = nonNegativeInteger(value.Level);
  if (level === null) addUnknown(unknownCounts, 'level');

  const natureSource = typeof value.MintedNature === 'string' && value.MintedNature.trim() ? value.MintedNature : value.Nature;
  const nature = sourceId(natureSource);
  if (nature === null) addUnknown(unknownCounts, 'nature');

  const ability = sourceId(value.Ability?.AbilityName);
  if (ability === null) addUnknown(unknownCounts, 'ability');

  const rawHeldItem = sourceId(value.HeldItem?.id);
  const heldItem = rawHeldItem === 'minecraft:air' ? null : rawHeldItem;
  if (heldItem === null) addUnknown(unknownCounts, 'heldItem');

  const equippedMoves = normalizeMoves(value.MoveSet, 'equippedMoves', MAX_EQUIPPED_MOVES, unknownCounts);
  const learnedMoves = normalizeMoves(value.BenchedMoves, 'learnedMoves', MAX_LEARNED_MOVES, unknownCounts);

  const battleStats = normalizeBattleStats(value, location, unknownCounts);
  const individual = {
    uuid,
    speciesId,
    formId,
    shiny,
    aspects,
    level,
    location,
    equippedMoves: equippedMoves.moves,
    equippedMovesKnown: equippedMoves.known,
    learnedMoves: learnedMoves.moves,
    learnedMovesKnown: learnedMoves.known,
    observed: {nature, ability, heldItem},
    battleStats,
  };
  output.push(individual);
}

function collectIndividuals(partyData, pcData) {
  const individuals = [];
  const seenUuids = new Set();
  const unknownCounts = Object.create(null);

  for (const [key, value] of Object.entries(partyData)) {
    const match = key.match(/^Slot(\d+)$/);
    if (!match) continue;
    const slot = Number(match[1]);
    if (occupiedIndividual(value) && slot > 5) fail('ERR_IMPORT_SLOT', 'A party tem slot fora do limite esperado; snapshot recusado.');
    collectSlot(value, {container: 'party', slot}, individuals, seenUuids, unknownCounts);
  }

  let boxCount = 0;
  for (const [boxKey, boxData] of Object.entries(pcData)) {
    const boxMatch = boxKey.match(/^Box(\d+)$/);
    if (!boxMatch) continue;
    boxCount++;
    if (boxCount > MAX_PC_BOXES) fail('ERR_IMPORT_LIMIT', 'A quantidade de caixas excede o limite seguro de importação.');
    if (!isRecord(boxData)) fail('ERR_IMPORT_SLOT', 'Uma caixa do PC tem estrutura inválida; snapshot recusado.');
    const box = Number(boxMatch[1]);
    const boxName = typeof boxData.BoxName === 'string' ? boxData.BoxName : null;
    for (const [slotKey, value] of Object.entries(boxData)) {
      const slotMatch = slotKey.match(/^Slot(\d+)$/);
      if (!slotMatch) continue;
      const slot = Number(slotMatch[1]);
      collectSlot(value, {container: 'pc', box, boxName, slot}, individuals, seenUuids, unknownCounts);
    }
  }
  return {individuals, unknownCounts};
}

function warningsFor(counts) {
  const warnings = [];
  const labels = {
    formId: ['FormId ausente ou inválido', 'formId="unknown"'],
    shiny: ['Shiny ausente ou inválido', 'shiny=null'],
    aspects: ['Features ausente ou inválido', 'aspects=null'],
    level: ['Level ausente ou inválido', 'level=null'],
    nature: ['Nature/MintedNature ausente ou inválida', 'nature=null'],
    ability: ['AbilityName ausente ou inválido', 'ability=null'],
    heldItem: ['HeldItem.id ausente ou inválido', 'heldItem=null não confirma que o Pokémon esteja sem item'],
    equippedMoves: ['MoveSet ausente', 'equippedMoves=[] representa desconhecido'],
    learnedMoves: ['BenchedMoves ausente', 'learnedMoves=[] representa desconhecido'],
    movePp: ['MovePP ausente ou inválido', 'pp=null'],
    equippedMovesPpUps: ['RaisedPPStages ausente em MoveSet', 'ppUps=null'],
    learnedMovesPpUps: ['RaisedPPStages ausente em BenchedMoves', 'ppUps=null'],
    ivs: ['IVs ausentes ou incompletos', 'nenhum IV foi preenchido automaticamente'],
    hyperTrainedIvs: ['HyperTrained ausente ou incompleto', 'nenhum override foi presumido'],
    evs: ['EVs ausentes ou incompletos', 'nenhum EV foi preenchido automaticamente'],
  };
  for (const [key, [label, meaning]] of Object.entries(labels)) {
    const count = counts[key] || 0;
    if (count > 0) warnings.push(`${label} em ${count} campo(s); ${meaning}.`);
  }
  if (warnings.length) warnings.push('Campos desconhecidos permanecem explícitos; nenhum valor ausente é preenchido automaticamente.');
  return warnings;
}

function readOptionalPcSource(readSource, pcPath) {
  try {
    return readSource(pcPath, 'pc', MAX_SOURCE_BYTES);
  } catch (error) {
    if (error instanceof PlayerImportError && error.code === 'ERR_IMPORT_SOURCE_MISSING' && error.source === 'pc') {
      return null;
    }
    throw error;
  }
}

function publicImportFailure(error) {
  if (error instanceof PlayerImportError) return error;
  if (error?.code === 'ENOENT') return new PlayerImportError('ERR_IMPORT_SOURCE_MISSING', GENERIC_SOURCE_MISSING);
  return new PlayerImportError(
    'ERR_IMPORT_FAILED',
    'A importação da party/PC falhou. Confirme que os dados foram salvos e tente novamente.',
  );
}

/** Caminhos dos arquivos que compõem o snapshot, para monitoramento. Lança PlayerImportError. */
function resolvePlayerSourcePaths(options = {}) {
  try {
    const {configPath, propertiesPath, partyPath, pcPath} = locateSaveSource(options);
    return propertiesPath !== null ? {configPath, propertiesPath, partyPath, pcPath} : {configPath, partyPath, pcPath};
  } catch (error) {
    throw publicImportFailure(error);
  }
}

function readPlayerSnapshotFromConfig(options = {}) {
  const now = options.now || (() => new Date());
  try {
    const {configPath, propertiesPath, partyPath, pcPath, readSource, initialConfigSource, initialProperties, worldName} =
      locateSaveSource(options);

    const partyFirst = readSource(partyPath, 'party', MAX_SOURCE_BYTES);
    const pcFirst = readOptionalPcSource(readSource, pcPath);
    const partyData = parseBoundedNbt(partyFirst.bytes, 'party');
    const pcData = pcFirst === null ? {} : parseBoundedNbt(pcFirst.bytes, 'pc');
    const {individuals, unknownCounts} = collectIndividuals(partyData, pcData);

    const partyAgain = readSource(partyPath, 'party', MAX_SOURCE_BYTES);
    const pcAgain = readOptionalPcSource(readSource, pcPath);
    const propertiesAgain = propertiesPath !== null ? readSource(propertiesPath, 'server.properties', MAX_PROPERTIES_BYTES) : null;
    const configAgain = readSource(configPath, 'config', MAX_CONFIG_BYTES);
    const pcStable = pcFirst === null ? pcAgain === null : pcAgain !== null && sameObservation(pcFirst, pcAgain);
    const propertiesStable =
      initialProperties === null
        ? propertiesAgain === null
        : propertiesAgain !== null && sameObservation(initialProperties, propertiesAgain);
    if (!sameObservation(partyFirst, partyAgain) || !pcStable || !propertiesStable || !sameObservation(initialConfigSource, configAgain)) {
      fail(
        'ERR_IMPORT_CHANGED',
        'Party, PC ou configuração do mundo mudou durante a leitura; atualize novamente após o servidor estabilizar.',
      );
    }

    const sources = [{kind: 'party', sha256: partyFirst.source.sha256, modifiedAt: partyFirst.source.modifiedAt}];
    if (pcFirst !== null) {
      sources.push({kind: 'pc', sha256: pcFirst.source.sha256, modifiedAt: pcFirst.source.modifiedAt});
    }
    const snapshot = {
      schemaVersion: 2,
      capturedAt: now().toISOString(),
      worldName,
      consistency: 'best-effort',
      sources,
      individuals,
    };
    const warnings = warningsFor(unknownCounts);
    if (pcFirst === null) {
      warnings.push('Arquivo de PC ainda não existe neste mundo; apenas a party foi importada.');
    }
    if (warnings.length) snapshot.warnings = warnings;
    if (Buffer.byteLength(JSON.stringify(snapshot), 'utf8') > MAX_OUTPUT_BYTES) {
      fail('ERR_IMPORT_LIMIT', 'O snapshot excede o limite seguro de resposta.');
    }
    return snapshot;
  } catch (error) {
    throw publicImportFailure(error);
  }
}

function publicPlayerImportError(error) {
  return error instanceof PlayerImportError
    ? error.message
    : 'A importação da party/PC falhou. Confirme que os dados foram salvos e tente novamente.';
}

module.exports = {
  PlayerImportError,
  publicPlayerImportError,
  readPlayerSnapshotFromConfig,
  resolvePlayerSourcePaths,
  readStableSource,
};
