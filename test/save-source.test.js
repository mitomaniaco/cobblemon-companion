import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {createRequire} from 'node:module';
import {afterAll, describe, expect, it} from 'vitest';

const require = createRequire(import.meta.url);
const {
  PlayerImportError,
  readPlayerSnapshotFromConfig,
  readStableSource,
  resolvePlayerSourcePaths,
} = require('../electron/player-import.cjs');
const {createSaveAccountRegistry} = require('../electron/accounts.cjs');
const {readGuideProgressFromConfig, resolveProgressSourcePaths} = require('../electron/lib/progress.cjs');
const {readConfiguredPlayerUuid} = require('../electron/lib/save-source.cjs');

const UUID_A = '11111111-2222-4333-8444-555555555555';
const UUID_B = '66666666-7777-4888-8999-aaaaaaaaaaaa';
const EMPTY_COMPOUND = zlib.gzipSync(Buffer.from([0x0a, 0x00, 0x00, 0x00]));
const roots = [];

afterAll(() => {
  for (const root of roots) fs.rmSync(root, {recursive: true, force: true});
});

function makeInstance({
  worldName = 'mundo-sp',
  withUsercache = true,
  withPc = false,
  profiles = false,
  packId = 'society-sunlit-cobblemon',
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-save-source-'));
  roots.push(root);
  const instanceRoot = path.join(root, 'minecraft');
  const worldRoot = path.join(instanceRoot, 'saves', worldName);
  fs.mkdirSync(worldRoot, {recursive: true});
  if (withUsercache) {
    fs.writeFileSync(
      path.join(instanceRoot, 'usercache.json'),
      JSON.stringify([
        {uuid: UUID_A, name: 'Treinador'},
        {uuid: UUID_B, name: 'Treinador'},
      ]),
    );
  }
  const shard = UUID_A.slice(0, 2);
  const partyPath = path.join(worldRoot, 'pokemon', 'playerpartystore', shard, `${UUID_A}.dat`);
  fs.mkdirSync(path.dirname(partyPath), {recursive: true});
  fs.writeFileSync(partyPath, EMPTY_COMPOUND);
  const pcPath = path.join(worldRoot, 'pokemon', 'pcstore', shard, `${UUID_A}.dat`);
  if (withPc) {
    fs.mkdirSync(path.dirname(pcPath), {recursive: true});
    fs.writeFileSync(pcPath, EMPTY_COMPOUND);
  }
  const configPath = path.join(root, 'config.json');
  const profile = {instanceRoot, worldName, playerUuid: UUID_A, packId};
  const payload = profiles
    ? {
        activeProfileId: 'sunlit',
        profiles: {
          sunlit: {label: 'Sunlit', ...profile},
          other: {label: 'Other', serverRoot: path.join(root, 'other-server'), playerUuid: UUID_B, packId: 'all-the-mons'},
        },
      }
    : profile;
  fs.writeFileSync(configPath, JSON.stringify(payload));
  return {root, instanceRoot, worldRoot, worldName, partyPath, pcPath, configPath};
}

describe('origem unificada de save (instância singleplayer, multi-perfil e PC opcional)', () => {
  it('importa party em instância singleplayer sem server.properties e sem pcstore', () => {
    const env = makeInstance({withPc: false});
    const snapshot = readPlayerSnapshotFromConfig({configPath: env.configPath});
    expect(snapshot.worldName).toBe(env.worldName);
    expect(snapshot.individuals).toEqual([]);
    expect(snapshot.sources.map((source) => source.kind)).toEqual(['party']);
    expect(snapshot.warnings).toContain('Arquivo de PC ainda não existe neste mundo; apenas a party foi importada.');

    const paths = resolvePlayerSourcePaths({configPath: env.configPath});
    expect(paths).toEqual({
      configPath: env.configPath,
      partyPath: fs.realpathSync(env.partyPath),
      pcPath: path.join(fs.realpathSync(env.worldRoot), 'pokemon', 'pcstore', UUID_A.slice(0, 2), `${UUID_A}.dat`),
    });
  });

  it('detecta PC criado durante a leitura (corrida) e falha com ERR_IMPORT_CHANGED', () => {
    const env = makeInstance({withPc: false});
    let pcCalls = 0;
    const readSource = (filePath, kind, maxBytes) => {
      if (kind === 'pc') {
        pcCalls += 1;
        if (pcCalls === 2) {
          fs.mkdirSync(path.dirname(env.pcPath), {recursive: true});
          fs.writeFileSync(env.pcPath, EMPTY_COMPOUND);
        }
      }
      return readStableSource(filePath, kind, maxBytes);
    };
    assert.throws(
      () => readPlayerSnapshotFromConfig({configPath: env.configPath, readSource}),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_CHANGED',
    );
  });

  it('suporta formato multi-perfil (activeProfileId + profiles) e preserva demais perfis ao trocar conta', () => {
    const env = makeInstance({profiles: true, withPc: true});
    const partyB = path.join(env.worldRoot, 'pokemon', 'playerpartystore', UUID_B.slice(0, 2), `${UUID_B}.dat`);
    fs.mkdirSync(path.dirname(partyB), {recursive: true});
    fs.writeFileSync(partyB, EMPTY_COMPOUND);

    expect(readConfiguredPlayerUuid(env.configPath)).toBe(UUID_A);
    const snapshot = readPlayerSnapshotFromConfig({configPath: env.configPath});
    expect(snapshot.sources.map((source) => source.kind)).toEqual(['party', 'pc']);

    const registry = createSaveAccountRegistry({configPath: env.configPath});
    const list = registry.list();
    expect(list.accounts).toHaveLength(2);
    const other = list.accounts.find((account) => !account.isSelected);
    registry.select(other.id);

    const saved = JSON.parse(fs.readFileSync(env.configPath, 'utf8'));
    expect(saved.activeProfileId).toBe('sunlit');
    expect(saved.profiles.sunlit.playerUuid).toBe(UUID_B);
    expect(saved.profiles.other.packId).toBe('all-the-mons');
    expect(readConfiguredPlayerUuid(env.configPath)).toBe(UUID_B);
  });

  it('lista conta configurada em singleplayer mesmo sem usercache.json', () => {
    const env = makeInstance({withUsercache: false, withPc: false});
    const list = createSaveAccountRegistry({configPath: env.configPath}).list();
    expect(list.accounts).toHaveLength(1);
    expect(list.accounts[0].isSelected).toBe(true);
    expect(list.accounts[0].selectable).toBe(true);
    expect(list.accounts[0].partyLastWriteAt).not.toBeNull();
    expect(list.accounts[0].pcLastWriteAt).toBeNull();
  });

  it('lê progresso em instância singleplayer com propertiesPath nulo', () => {
    const env = makeInstance();
    const advDir = path.join(env.worldRoot, 'advancements');
    fs.mkdirSync(advDir, {recursive: true});
    fs.writeFileSync(path.join(advDir, `${UUID_A}.json`), JSON.stringify({}));
    const paths = resolveProgressSourcePaths({configPath: env.configPath});
    expect(paths.propertiesPath).toBeNull();
    expect(paths.resolution.propertiesSha256).toBeNull();
    const progress = readGuideProgressFromConfig({configPath: env.configPath});
    expect(progress.sources.map((source) => source.kind)).toEqual(['pika-advancements']);
  });

  it('rejeita combinações inválidas e escape de diretório em worldName', () => {
    const env = makeInstance();
    const badPath = (payload) => {
      const file = path.join(env.root, `bad-${Math.random().toString(16).slice(2)}.json`);
      fs.writeFileSync(file, JSON.stringify(payload));
      return file;
    };

    assert.throws(
      () =>
        readPlayerSnapshotFromConfig({
          configPath: badPath({serverRoot: env.instanceRoot, instanceRoot: env.instanceRoot, worldName: 'a', playerUuid: UUID_A}),
        }),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_CONFIG',
    );
    assert.throws(
      () => readPlayerSnapshotFromConfig({configPath: badPath({instanceRoot: env.instanceRoot, worldName: '../fora', playerUuid: UUID_A})}),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_PATH',
    );
    assert.throws(
      () =>
        readPlayerSnapshotFromConfig({
          configPath: badPath({instanceRoot: env.instanceRoot, worldName: env.worldName, playerUuid: UUID_A, packId: 'BAD PACK!'}),
        }),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_CONFIG',
    );
    assert.throws(
      () =>
        readPlayerSnapshotFromConfig({
          configPath: badPath({
            activeProfileId: 'missing',
            profiles: {a: {instanceRoot: env.instanceRoot, worldName: env.worldName, playerUuid: UUID_A}},
          }),
        }),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_CONFIG',
    );
    assert.throws(
      () =>
        readPlayerSnapshotFromConfig({
          configPath: badPath({
            serverRoot: env.instanceRoot,
            activeProfileId: 'a',
            profiles: {a: {instanceRoot: env.instanceRoot, worldName: env.worldName, playerUuid: UUID_A}},
          }),
        }),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_CONFIG',
    );
  });
});
