import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {createRequire} from 'node:module';
import {afterAll, describe, expect, it} from 'vitest';

const require = createRequire(import.meta.url);
const {PlayerImportError, readPlayerSnapshotFromConfig} = require('../electron/player-import.cjs');

const PLAYER_UUID = '11111111-2222-4333-8444-555555555555';
const roots = [];

afterAll(() => {
  for (const root of roots) fs.rmSync(root, {recursive: true, force: true});
});

function u16(value) {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(value);
  return b;
}
function i32(value) {
  const b = Buffer.alloc(4);
  b.writeInt32BE(value);
  return b;
}
function nbtName(name) {
  const bytes = Buffer.from(name, 'utf8');
  return Buffer.concat([u16(bytes.length), bytes]);
}
function byteTag(name, value) {
  return Buffer.concat([Buffer.from([1]), nbtName(name), Buffer.from([value & 0xff])]);
}
function intTag(name, value) {
  return Buffer.concat([Buffer.from([3]), nbtName(name), i32(value)]);
}
function stringTag(name, value) {
  const bytes = Buffer.from(value, 'utf8');
  return Buffer.concat([Buffer.from([8]), nbtName(name), u16(bytes.length), bytes]);
}
function intArrayTag(name, values) {
  return Buffer.concat([Buffer.from([11]), nbtName(name), i32(values.length), ...values.map(i32)]);
}
function compoundBody(tags) {
  return Buffer.concat([...tags, Buffer.from([0])]);
}
function compoundTag(name, tags) {
  return Buffer.concat([Buffer.from([10]), nbtName(name), compoundBody(tags)]);
}
function listOfCompounds(name, items) {
  return Buffer.concat([Buffer.from([9]), nbtName(name), Buffer.from([10]), i32(items.length), ...items.map(compoundBody)]);
}
function rootNbt(tags) {
  return zlib.gzipSync(Buffer.concat([Buffer.from([10]), u16(0), ...tags, Buffer.from([0])]));
}

function makeLegacyMon({
  version = '1.5.2',
  species = 'cobblemon:wingull',
  formId = 'normal',
  uuid = [1, 2, 3, 4],
  ivs = {attack: 22, defence: 1, special_attack: 19, special_defence: 11, speed: 8},
  evs = {},
  heldItem = null,
  extraRootTags = [],
} = {}) {
  const tags = [
    stringTag('Species', species),
    stringTag('FormId', formId),
    intArrayTag('UUID', uuid),
    byteTag('Shiny', 0),
    intTag('Level', 14),
    stringTag('Nature', 'cobblemon:naive'),
    compoundTag('Ability', [stringTag('AbilityName', 'hydration')]),
    listOfCompounds('MoveSet', [[stringTag('MoveName', 'quickattack'), intTag('MovePP', 30), intTag('RaisedPPStages', 0)]]),
    listOfCompounds('BenchedMoves', [[stringTag('MoveName', 'watergun'), intTag('RaisedPPStages', 0)]]),
  ];
  if (version !== null) tags.push(stringTag('CobblemonVersion', version));
  if (ivs !== null) {
    tags.push(
      compoundTag(
        'IVs',
        Object.entries(ivs).map(([k, v]) => intTag(k, v)),
      ),
    );
  }
  if (evs !== null) {
    tags.push(
      compoundTag(
        'EVs',
        Object.entries(evs).map(([k, v]) => intTag(k, v)),
      ),
    );
  }
  if (heldItem !== null) tags.push(compoundTag('HeldItem', [stringTag('id', heldItem)]));
  tags.push(...extraRootTags);
  return tags;
}

function writeLegacyWorld(slotTags) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-legacy15-'));
  roots.push(root);
  const instanceRoot = path.join(root, 'minecraft');
  const worldRoot = path.join(instanceRoot, 'saves', 'sunlit-test');
  const shard = PLAYER_UUID.slice(0, 2);
  const partyPath = path.join(worldRoot, 'pokemon', 'playerpartystore', shard, `${PLAYER_UUID}.dat`);
  fs.mkdirSync(path.dirname(partyPath), {recursive: true});
  fs.writeFileSync(partyPath, rootNbt([compoundTag('Slot0', slotTags)]));
  const configPath = path.join(root, 'config.json');
  fs.writeFileSync(configPath, JSON.stringify({instanceRoot, worldName: 'sunlit-test', playerUuid: PLAYER_UUID}));
  return configPath;
}

describe('parser NBT do Cobblemon 1.5.x (fail-closed)', () => {
  it('lê IVs planos com stat omitido como 0, EVs vazios/parciais como 0 e hyperTrainedIvs como null conhecido', () => {
    const configPath = writeLegacyWorld(
      makeLegacyMon({
        ivs: {attack: 22, defence: 1, special_attack: 19, special_defence: 11, speed: 8},
        evs: {special_attack: 3, special_defence: 1},
        heldItem: 'minecraft:air',
        extraRootTags: [byteTag('alolan', 0), byteTag('GmaxFactor', 1)],
      }),
    );
    const snapshot = readPlayerSnapshotFromConfig({configPath});
    expect(snapshot.individuals).toHaveLength(1);
    const [mon] = snapshot.individuals;
    expect(mon.speciesId).toBe('cobblemon:wingull');
    expect(mon.observed.heldItem).toBeNull();
    expect(mon.aspects).toEqual([]);
    expect(mon.battleStats.ivs.hp).toEqual({
      state: 'known',
      value: 0,
      provenance: {sourceKind: 'party', nbtPath: 'Slot0.IVs.hp'},
    });
    expect(mon.battleStats.ivs.atk.value).toBe(22);
    expect(mon.battleStats.hyperTrainedIvs.hp).toEqual({
      state: 'known',
      value: null,
      provenance: {sourceKind: 'party', nbtPath: 'Slot0.IVs.hp'},
    });
    expect(mon.battleStats.evs.hp.value).toBe(0);
    expect(mon.battleStats.evs.spa.value).toBe(3);
    expect(mon.battleStats.evs.spd.value).toBe(1);
  });

  it('coleta aspectos de bandeira da raiz em 1.5.2 (alolan=1b) sem confundir tags PascalCase', () => {
    const configPath = writeLegacyWorld(
      makeLegacyMon({
        species: 'cobblemon:vulpix',
        formId: 'alola',
        extraRootTags: [byteTag('alolan', 1), byteTag('galarian', 0), byteTag('Tradeable', 1), byteTag('GmaxFactor', 1)],
      }),
    );
    const [mon] = readPlayerSnapshotFromConfig({configPath}).individuals;
    expect(mon.aspects).toEqual(['alolan']);
  });

  it('mantém stats unknown quando os compostos IVs ou EVs estão ausentes no NBT 1.5.2', () => {
    const configPath = writeLegacyWorld(makeLegacyMon({ivs: null, evs: null}));
    const [mon] = readPlayerSnapshotFromConfig({configPath}).individuals;
    expect(mon.battleStats.ivs.hp.state).toBe('unknown');
    expect(mon.battleStats.hyperTrainedIvs.hp.state).toBe('unknown');
    expect(mon.battleStats.evs.hp.state).toBe('unknown');
  });

  it('recusa formato plano sem CobblemonVersion 1.5.x (fail-closed contra versões desconhecidas)', () => {
    const configPath = writeLegacyWorld(makeLegacyMon({version: '1.8.0'}));
    assert.throws(
      () => readPlayerSnapshotFromConfig({configPath}),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_STATS',
    );
  });

  it('recusa mistura de chaves com namespace, chave estranha ou soma de EV acima de 510 no formato 1.5.2', () => {
    assert.throws(
      () => readPlayerSnapshotFromConfig({configPath: writeLegacyWorld(makeLegacyMon({ivs: {'cobblemon:hp': 10, attack: 10}}))}),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_STATS',
    );
    assert.throws(
      () => readPlayerSnapshotFromConfig({configPath: writeLegacyWorld(makeLegacyMon({ivs: {unknown_stat: 10}}))}),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_STATS',
    );
    assert.throws(
      () =>
        readPlayerSnapshotFromConfig({
          configPath: writeLegacyWorld(makeLegacyMon({evs: {hp: 252, attack: 252, speed: 7}})),
        }),
      (error) => error instanceof PlayerImportError && error.code === 'ERR_IMPORT_STATS',
    );
  });
});
