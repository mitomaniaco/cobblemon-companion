import fs from 'node:fs';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';

const require = createRequire(import.meta.url);
const {readPrismInstanceIcon} = require('../electron/lib/pack-icon.cjs');

const tempDirs = new Set();
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);
const WEBP_BYTES = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x10, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(16)]);

afterEach(() => {
  for (const dir of tempDirs) fs.rmSync(dir, {recursive: true, force: true});
  tempDirs.clear();
});

function createPrismLayout(iconKey, iconFilename, iconBytes) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-icon-'));
  tempDirs.add(root);
  const instanceDir = path.join(root, 'instances', 'TestPack');
  const minecraftDir = path.join(instanceDir, 'minecraft');
  const iconsDir = path.join(root, 'icons');
  fs.mkdirSync(minecraftDir, {recursive: true});
  fs.mkdirSync(iconsDir, {recursive: true});
  fs.writeFileSync(path.join(instanceDir, 'instance.cfg'), `[General]\nname=Test Pack\niconKey=${iconKey}\n`, 'utf8');
  if (iconFilename && iconBytes) {
    fs.writeFileSync(path.join(iconsDir, iconFilename), iconBytes);
  }
  return {root, instanceDir, minecraftDir, iconsDir};
}

describe('readPrismInstanceIcon (ícone de modpack do PrismLauncher)', () => {
  it('lê PNG tanto a partir da pasta da instância quanto da subpasta minecraft/', () => {
    const {instanceDir, minecraftDir} = createPrismLayout('pack_alpha', 'pack_alpha.png', PNG_BYTES);
    const fromInstance = readPrismInstanceIcon(instanceDir);
    const fromMinecraft = readPrismInstanceIcon(minecraftDir);
    expect(fromInstance).toMatch(/^data:image\/png;base64,/);
    expect(fromMinecraft).toBe(fromInstance);
  });

  it('suporta WEBP e ignora ícones sem magic bytes de imagem', () => {
    const webp = createPrismLayout('pack_webp', 'pack_webp.webp', WEBP_BYTES);
    expect(readPrismInstanceIcon(webp.instanceDir)).toMatch(/^data:image\/webp;base64,/);

    const bad = createPrismLayout('pack_bad', 'pack_bad.png', Buffer.from('not-an-image'));
    expect(readPrismInstanceIcon(bad.instanceDir)).toBeNull();
  });

  it('rejeita path traversal no iconKey, arquivo acima de 512 KB ou instância sem instance.cfg', () => {
    const traversal = createPrismLayout('../secret', 'secret.png', PNG_BYTES);
    expect(readPrismInstanceIcon(traversal.instanceDir)).toBeNull();

    const oversized = createPrismLayout('pack_huge', 'pack_huge.png', Buffer.concat([PNG_BYTES, Buffer.alloc(520 * 1024)]));
    expect(readPrismInstanceIcon(oversized.instanceDir)).toBeNull();

    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-empty-'));
    tempDirs.add(emptyDir);
    expect(readPrismInstanceIcon(emptyDir)).toBeNull();
    expect(readPrismInstanceIcon(null)).toBeNull();
  });
});
