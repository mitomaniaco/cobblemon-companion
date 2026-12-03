'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {readPrismInstanceIcon} = require('./pack-icon.cjs');

const DEFAULT_CONFIG_PATH = path.join(__dirname, '..', '..', 'config.json');
const DEFAULT_PACK_ID = 'all-the-mons';
const MAX_CONFIG_BYTES = 1024 * 1024;
const MAX_PROPERTIES_BYTES = 1024 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const PACK_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PROFILE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

class PlayerImportError extends Error {
  constructor(code, message, source) {
    super(message);
    this.name = 'PlayerImportError';
    this.code = code;
    this.source = source;
  }
}

/** Mensagens das fontes ausentes. Nunca contêm caminho, nome de mundo ou UUID. */
const SOURCE_MISSING_MESSAGES = Object.freeze({
  config: 'Não encontramos o config.json. Confira se o arquivo existe e se o caminho do servidor está configurado.',
  serverRoot: 'Não encontramos a pasta do servidor configurada. Confira o caminho do servidor no config.json.',
  instanceRoot: 'Não encontramos a pasta da instância configurada. Confira o caminho da instância no config.json.',
  'server.properties': 'Não encontramos o server.properties na pasta do servidor. Confira se o servidor já foi iniciado nessa pasta.',
  world: 'Não encontramos o mundo ativo configurado. Confira se o mundo ainda existe na pasta configurada.',
  party: 'Ainda não há dados da party deste jogador neste mundo. Entre no mundo e salve o jogo.',
  pc: 'Ainda não há dados do PC deste jogador neste mundo. Entre no mundo e salve o jogo.',
});

function fail(code, message, source) {
  throw new PlayerImportError(code, message, source);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sourceLabel(kind) {
  if (kind === 'party') return 'party';
  if (kind === 'pc') return 'PC';
  if (kind === 'server.properties') return 'server.properties';
  return 'configuração local';
}

function readStableSource(filePath, kind, maxBytes) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const before = fs.fstatSync(fd);
    if (!before.isFile()) fail('ERR_IMPORT_SOURCE_TYPE', `A fonte de ${sourceLabel(kind)} não é um arquivo regular.`);
    if (before.size > maxBytes) fail('ERR_IMPORT_TOO_LARGE', `A fonte de ${sourceLabel(kind)} excede o limite seguro de leitura.`);
    if (before.size < 0) fail('ERR_IMPORT_SOURCE_SIZE', `O tamanho da fonte de ${sourceLabel(kind)} é inválido.`);

    const bytes = Buffer.allocUnsafe(before.size);
    let offset = 0;
    while (offset < bytes.length) {
      const read = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (read === 0) fail('ERR_IMPORT_CHANGED', 'Os arquivos mudaram durante a leitura; atualize novamente após o servidor estabilizar.');
      offset += read;
    }

    const after = fs.fstatSync(fd);
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs || before.ino !== after.ino) {
      fail('ERR_IMPORT_CHANGED', 'Os arquivos mudaram durante a leitura; atualize novamente após o servidor estabilizar.');
    }
    const modifiedAt = after.mtime.toISOString();
    return {
      bytes,
      source: {
        kind,
        sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
        modifiedAt,
        size: bytes.length,
      },
      observed: {mtimeMs: after.mtimeMs, ctimeMs: after.ctimeMs, ino: after.ino},
    };
  } catch (error) {
    if (error instanceof PlayerImportError) throw error;
    if (error && error.code === 'ENOENT') {
      if (kind === 'party' || kind === 'pc') fail('ERR_IMPORT_SOURCE_MISSING', SOURCE_MISSING_MESSAGES[kind], kind);
      if (kind === 'server.properties') fail('ERR_IMPORT_SERVER_CONFIG', SOURCE_MISSING_MESSAGES['server.properties'], 'server.properties');
      fail('ERR_IMPORT_CONFIG', SOURCE_MISSING_MESSAGES.config, 'config');
    }
    fail('ERR_IMPORT_READ', `Falha ao ler a fonte de ${sourceLabel(kind)}.`);
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* fechamento best-effort */
      }
    }
  }
}

function sameObservation(left, right) {
  return (
    left.source.sha256 === right.source.sha256 &&
    left.source.modifiedAt === right.source.modifiedAt &&
    left.source.size === right.source.size &&
    left.observed.mtimeMs === right.observed.mtimeMs &&
    left.observed.ctimeMs === right.observed.ctimeMs &&
    left.observed.ino === right.observed.ino
  );
}

function ensureWithin(parent, candidate, label) {
  const relative = path.relative(parent, candidate);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    fail('ERR_IMPORT_PATH', `${label} precisa estar dentro do diretório configurado.`);
  }
  return candidate;
}

function realDirectory(parent, candidate, label) {
  try {
    const parentReal = fs.realpathSync(parent);
    const candidateReal = fs.realpathSync(candidate);
    ensureWithin(parentReal, candidateReal, label);
    if (!fs.statSync(candidateReal).isDirectory()) fail('ERR_IMPORT_PATH', `${label} não é uma pasta válida.`);
    return {parentReal, candidateReal};
  } catch (error) {
    if (error instanceof PlayerImportError) throw error;
    if (error?.code === 'ENOENT') fail('ERR_IMPORT_WORLD', SOURCE_MISSING_MESSAGES.world, 'world');
    fail('ERR_IMPORT_WORLD', `Não foi possível acessar ${label} dentro do diretório configurado.`, 'world');
  }
}

function containedFile(directory, parts, label) {
  const candidate = path.resolve(directory, ...parts);
  ensureWithin(directory, candidate, label);
  try {
    const real = fs.realpathSync(candidate);
    ensureWithin(directory, real, label);
    if (!fs.statSync(real).isFile()) fail('ERR_IMPORT_PATH', `${label} não é um arquivo válido.`);
    return real;
  } catch (error) {
    if (error instanceof PlayerImportError) throw error;
    if (error && error.code === 'ENOENT') return candidate;
    fail('ERR_IMPORT_PATH', `Não foi possível validar a fonte de ${label}.`);
  }
}

function parseJsonObject(bytes, label) {
  try {
    const value = JSON.parse(bytes.toString('utf8'));
    if (!isRecord(value)) fail('ERR_IMPORT_CONFIG', `A fonte de ${label} precisa conter um objeto JSON.`);
    return value;
  } catch (error) {
    if (error instanceof PlayerImportError) throw error;
    fail('ERR_IMPORT_CONFIG', `Não foi possível interpretar ${label}.`);
  }
}

function parseWorldName(bytes) {
  const text = bytes.toString('utf8');
  const matches = [...text.matchAll(/^\s*level-name\s*=\s*(.*?)\s*$/gm)];
  const worldName = matches.at(-1)?.[1];
  if (!worldName || worldName.includes('\0') || path.isAbsolute(worldName)) {
    fail('ERR_IMPORT_WORLD_NAME', 'server.properties não informa um nome relativo válido para o mundo ativo.');
  }
  return worldName;
}

function assertPackId(value) {
  if (value === undefined) return DEFAULT_PACK_ID;
  if (typeof value !== 'string' || !PACK_ID_PATTERN.test(value)) {
    fail('ERR_IMPORT_CONFIG', 'packId precisa ser um identificador válido na configuração local.');
  }
  return value;
}

function optionalPrismInstance(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !path.isAbsolute(value)) {
    fail('ERR_IMPORT_CONFIG', 'prismInstance precisa ser um caminho absoluto na configuração local.');
  }
  return path.resolve(value);
}

function assertProfileConfig(profile) {
  if (!isRecord(profile)) fail('ERR_IMPORT_CONFIG', 'O perfil ativo precisa ser um objeto JSON válido.');
  const hasServer = profile.serverRoot !== undefined;
  const hasInstance = profile.instanceRoot !== undefined;
  if (hasServer && hasInstance) {
    fail('ERR_IMPORT_CONFIG', 'Configure serverRoot ou instanceRoot, não ambos na mesma entrada.');
  }
  const prismInstance = optionalPrismInstance(profile.prismInstance);
  if (hasInstance) {
    if (typeof profile.instanceRoot !== 'string' || !path.isAbsolute(profile.instanceRoot)) {
      fail('ERR_IMPORT_CONFIG', 'instanceRoot precisa ser um caminho absoluto na configuração local.');
    }
    if (
      typeof profile.worldName !== 'string' ||
      profile.worldName.trim().length === 0 ||
      profile.worldName.includes('\0') ||
      path.isAbsolute(profile.worldName)
    ) {
      fail('ERR_IMPORT_CONFIG', 'worldName precisa ser um nome relativo válido na configuração local.');
    }
    if (typeof profile.playerUuid !== 'string' || !UUID_PATTERN.test(profile.playerUuid)) {
      fail('ERR_IMPORT_CONFIG', 'playerUuid precisa ser um UUID válido na configuração local.');
    }
    return {
      mode: 'instance',
      instanceRoot: path.resolve(profile.instanceRoot),
      prismInstance,
      worldName: profile.worldName.trim(),
      playerUuid: profile.playerUuid.toLowerCase(),
      packId: assertPackId(profile.packId),
    };
  }
  if (typeof profile.serverRoot !== 'string' || !path.isAbsolute(profile.serverRoot)) {
    fail('ERR_IMPORT_CONFIG', 'serverRoot precisa ser um caminho absoluto na configuração local.');
  }
  if (typeof profile.playerUuid !== 'string' || !UUID_PATTERN.test(profile.playerUuid)) {
    fail('ERR_IMPORT_CONFIG', 'playerUuid precisa ser um UUID válido na configuração local.');
  }
  return {
    mode: 'server',
    serverRoot: path.resolve(profile.serverRoot),
    prismInstance,
    playerUuid: profile.playerUuid.toLowerCase(),
    packId: assertPackId(profile.packId),
  };
}

/**
 * Extrai o perfil ativo do `config.json`. Aceita o formato plano atual (`serverRoot` ou `instanceRoot` na raiz)
 * ou o formato multi-perfil (`activeProfileId` + `profiles`). Misturar os dois formatos falha fechado.
 */
function extractActiveProfile(rawConfig) {
  if (!isRecord(rawConfig)) fail('ERR_IMPORT_CONFIG', 'A fonte de config.json precisa conter um objeto JSON.');
  const hasProfiles = rawConfig.profiles !== undefined || rawConfig.activeProfileId !== undefined;
  if (!hasProfiles) {
    return {activeProfileId: null, profile: assertProfileConfig(rawConfig), rawConfig};
  }
  if (rawConfig.serverRoot !== undefined || rawConfig.instanceRoot !== undefined || rawConfig.playerUuid !== undefined) {
    fail('ERR_IMPORT_CONFIG', 'config.json não pode misturar campos na raiz com profiles.');
  }
  if (!isRecord(rawConfig.profiles) || Object.keys(rawConfig.profiles).length === 0) {
    fail('ERR_IMPORT_CONFIG', 'profiles precisa listar ao menos um perfil válido no config.json.');
  }
  if (
    typeof rawConfig.activeProfileId !== 'string' ||
    !PROFILE_ID_PATTERN.test(rawConfig.activeProfileId) ||
    !Object.hasOwn(rawConfig.profiles, rawConfig.activeProfileId)
  ) {
    fail('ERR_IMPORT_CONFIG', 'activeProfileId precisa apontar para um perfil existente em profiles.');
  }
  const activeProfileId = rawConfig.activeProfileId;
  return {
    activeProfileId,
    profile: assertProfileConfig(rawConfig.profiles[activeProfileId]),
    rawConfig,
  };
}

/** Localiza e valida as fontes do save (servidor dedicado ou instância singleplayer/LAN) em modo somente leitura. */
function locateSaveSource(options = {}) {
  const configPath = options.configPath || DEFAULT_CONFIG_PATH;
  const readSource = options.readSource || readStableSource;
  const initialConfigSource = readSource(configPath, 'config', MAX_CONFIG_BYTES);
  const {activeProfileId, profile} = extractActiveProfile(parseJsonObject(initialConfigSource.bytes, 'config.json'));

  let rootDir;
  let worldRoot;
  let worldName;
  let propertiesPath = null;
  let initialProperties = null;

  if (profile.mode === 'instance') {
    try {
      rootDir = fs.realpathSync(profile.instanceRoot);
    } catch (error) {
      if (error?.code === 'ENOENT') fail('ERR_IMPORT_SOURCE_MISSING', SOURCE_MISSING_MESSAGES.instanceRoot, 'instanceRoot');
      throw error;
    }
    const savesCandidate = path.resolve(rootDir, 'saves');
    const {candidateReal: savesRoot} = realDirectory(rootDir, savesCandidate, 'A pasta saves');
    worldName = profile.worldName;
    const worldPath = path.resolve(savesRoot, worldName);
    ensureWithin(savesRoot, worldPath, 'O mundo ativo');
    worldRoot = realDirectory(savesRoot, worldPath, 'O mundo ativo').candidateReal;
  } else {
    try {
      rootDir = fs.realpathSync(profile.serverRoot);
    } catch (error) {
      if (error?.code === 'ENOENT') fail('ERR_IMPORT_SOURCE_MISSING', SOURCE_MISSING_MESSAGES.serverRoot, 'serverRoot');
      throw error;
    }
    propertiesPath = path.join(rootDir, 'server.properties');
    initialProperties = readSource(propertiesPath, 'server.properties', MAX_PROPERTIES_BYTES);
    worldName = parseWorldName(initialProperties.bytes);
    const worldPath = path.resolve(rootDir, worldName);
    ensureWithin(rootDir, worldPath, 'O mundo ativo');
    worldRoot = realDirectory(rootDir, worldPath, 'O mundo ativo').candidateReal;
  }

  const shard = profile.playerUuid.slice(0, 2);
  const playerStem = `${profile.playerUuid}.dat`;
  const partyPath = containedFile(worldRoot, ['pokemon', 'playerpartystore', shard, playerStem], 'party');
  const pcPath = containedFile(worldRoot, ['pokemon', 'pcstore', shard, playerStem], 'PC');

  return {
    mode: profile.mode,
    activeProfileId,
    configPath,
    propertiesPath,
    rootDir,
    worldRoot,
    worldName,
    playerUuid: profile.playerUuid,
    packId: profile.packId,
    partyPath,
    pcPath,
    readSource,
    initialConfigSource,
    initialProperties,
  };
}

/** Lê somente o UUID do perfil ativo no config.json (usado pela busca de skin); retorna null se ausente/inválido. */
function readConfiguredPlayerUuid(configPath = DEFAULT_CONFIG_PATH) {
  try {
    const stat = fs.statSync(configPath);
    if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (!isRecord(raw)) return null;
    const entry =
      isRecord(raw.profiles) && typeof raw.activeProfileId === 'string' && Object.hasOwn(raw.profiles, raw.activeProfileId)
        ? raw.profiles[raw.activeProfileId]
        : raw;
    return isRecord(entry) && typeof entry.playerUuid === 'string' && UUID_PATTERN.test(entry.playerUuid)
      ? entry.playerUuid.toLowerCase()
      : null;
  } catch {
    return null;
  }
}

/** Lê o `packId` do perfil ativo em `config.json`. Retorna `DEFAULT_PACK_ID` quando o arquivo não existe ou omite `packId`. */
function readConfiguredPackId(configPath = DEFAULT_CONFIG_PATH) {
  let raw;
  try {
    const stat = fs.statSync(configPath);
    if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) return DEFAULT_PACK_ID;
    raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    return DEFAULT_PACK_ID;
  }
  try {
    const {profile} = extractActiveProfile(raw);
    return profile.packId;
  } catch {
    if (isRecord(raw) && typeof raw.packId === 'string' && PACK_ID_PATTERN.test(raw.packId)) return raw.packId;
    return DEFAULT_PACK_ID;
  }
}

/** Lê o ícone da instância PrismLauncher associada ao perfil ativo, ou null se indisponível. */
function readConfiguredProfileIcon(configPath = DEFAULT_CONFIG_PATH) {
  let raw;
  try {
    const stat = fs.statSync(configPath);
    if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) return null;
    raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    return null;
  }
  try {
    const {profile} = extractActiveProfile(raw);
    const iconSource = profile.prismInstance ?? (profile.mode === 'instance' ? profile.instanceRoot : null);
    return iconSource ? readPrismInstanceIcon(iconSource) : null;
  } catch {
    return null;
  }
}

/** Lista perfis declarados em `config.json` sem expor caminhos, nomes de mundo ou UUIDs. */
function listConfiguredProfiles(configPath = DEFAULT_CONFIG_PATH) {
  let raw;
  try {
    const stat = fs.statSync(configPath);
    if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) return {activeProfileId: null, profiles: []};
    raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    return {activeProfileId: null, profiles: []};
  }
  if (!isRecord(raw) || !isRecord(raw.profiles)) return {activeProfileId: null, profiles: []};
  try {
    const {activeProfileId} = extractActiveProfile(raw);
    const profiles = Object.entries(raw.profiles).map(([id, entry]) => {
      const checked = assertProfileConfig(entry);
      const label = typeof entry.label === 'string' && entry.label.trim().length > 0 ? entry.label.trim() : id;
      const iconSource = checked.prismInstance ?? (checked.mode === 'instance' ? checked.instanceRoot : null);
      const iconDataUrl = iconSource ? readPrismInstanceIcon(iconSource) : null;
      return {id, label, packId: checked.packId, isActive: id === activeProfileId, iconDataUrl};
    });
    return {activeProfileId, profiles};
  } catch {
    return {activeProfileId: null, profiles: []};
  }
}

/** Alterna o `activeProfileId` em `config.json` de forma atômica, sem tocar em nenhum save. */
function selectConfiguredProfile(configPath = DEFAULT_CONFIG_PATH, profileId = '') {
  if (typeof profileId !== 'string' || !PROFILE_ID_PATTERN.test(profileId)) {
    fail('ERR_IMPORT_CONFIG', 'O perfil escolhido é inválido.');
  }
  let raw;
  try {
    const stat = fs.statSync(configPath);
    if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) throw new Error();
    raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    fail('ERR_IMPORT_CONFIG', 'Não foi possível ler o config.json para trocar de perfil.');
  }
  if (!isRecord(raw) || !isRecord(raw.profiles) || !Object.hasOwn(raw.profiles, profileId)) {
    fail('ERR_IMPORT_CONFIG', 'O perfil escolhido não existe no config.json.');
  }
  assertProfileConfig(raw.profiles[profileId]);
  const nextConfig = {...raw, activeProfileId: profileId};
  const tempPath = `${configPath}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tempPath, `${JSON.stringify(nextConfig, null, 2)}\n`, {flag: 'wx', mode: 0o600});
    fs.renameSync(tempPath, configPath);
  } catch {
    try {
      fs.rmSync(tempPath, {force: true});
    } catch {}
    fail('ERR_IMPORT_CONFIG', 'Não foi possível salvar o perfil escolhido na configuração local.');
  }
  return {activeProfileId: profileId, packId: assertProfileConfig(raw.profiles[profileId]).packId};
}

module.exports = {
  DEFAULT_CONFIG_PATH,
  DEFAULT_PACK_ID,
  MAX_CONFIG_BYTES,
  MAX_PROPERTIES_BYTES,
  UUID_PATTERN,
  PlayerImportError,
  extractActiveProfile,
  listConfiguredProfiles,
  locateSaveSource,
  readConfiguredPackId,
  readConfiguredPlayerUuid,
  readConfiguredProfileIcon,
  readStableSource,
  sameObservation,
  selectConfiguredProfile,
};
