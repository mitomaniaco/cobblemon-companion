'use strict';

// Leitura local somente-leitura de ícones de instância do PrismLauncher (instance.cfg → ../../icons/<iconKey>.*).
// Só devolve data URL de imagem validada; nunca grava em disco nem expõe caminhos locais ao renderer.
const fs = require('node:fs');
const path = require('node:path');

const MAX_CFG_BYTES = 64 * 1024;
const MAX_ICON_BYTES = 512 * 1024;
const SAFE_ICON_KEY = /^[a-zA-Z0-9._-]{1,128}$/;

const IMAGE_FORMATS = Object.freeze([
  {
    ext: '.png',
    mime: 'image/png',
    matches: (buf) => buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47,
  },
  {
    ext: '.webp',
    mime: 'image/webp',
    matches: (buf) =>
      buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  {
    ext: '.jpg',
    mime: 'image/jpeg',
    matches: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  {
    ext: '.jpeg',
    mime: 'image/jpeg',
    matches: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  {
    ext: '.gif',
    mime: 'image/gif',
    matches: (buf) => {
      const head = buf.subarray(0, 6).toString('ascii');
      return buf.length >= 6 && (head === 'GIF87a' || head === 'GIF89a');
    },
  },
]);

function isWithin(parent, candidate) {
  const rel = path.relative(parent, candidate);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

/** Localiza a pasta da instância do PrismLauncher (que contém `instance.cfg`), aceitando tanto a raiz quanto `/minecraft`. */
function findPrismInstanceDir(candidatePath) {
  if (typeof candidatePath !== 'string' || !path.isAbsolute(candidatePath)) return null;
  try {
    const real = fs.realpathSync(candidatePath);
    if (!fs.statSync(real).isDirectory()) return null;
    if (fs.existsSync(path.join(real, 'instance.cfg'))) return real;
    const base = path.basename(real).toLowerCase();
    if (base === 'minecraft' || base === '.minecraft') {
      const parent = path.dirname(real);
      if (fs.existsSync(path.join(parent, 'instance.cfg'))) return parent;
    }
    return null;
  } catch {
    return null;
  }
}

function readIconKey(cfgPath) {
  try {
    const stat = fs.statSync(cfgPath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_CFG_BYTES) return null;
    const text = fs.readFileSync(cfgPath, 'utf8');
    const match = text.match(/^\s*iconKey\s*=\s*(.+?)\s*$/m);
    const key = match?.[1]?.trim() ?? '';
    return SAFE_ICON_KEY.test(key) ? key : null;
  } catch {
    return null;
  }
}

/** Lê o ícone da instância do PrismLauncher como `data:image/...;base64,...`, ou `null` se ausente/inválido. */
function readPrismInstanceIcon(candidatePath) {
  const instanceDir = findPrismInstanceDir(candidatePath);
  if (!instanceDir) return null;
  const iconKey = readIconKey(path.join(instanceDir, 'instance.cfg'));
  if (!iconKey) return null;
  const iconsDirCandidate = path.resolve(instanceDir, '..', '..', 'icons');
  let iconsDir;
  try {
    iconsDir = fs.realpathSync(iconsDirCandidate);
    if (!fs.statSync(iconsDir).isDirectory()) return null;
  } catch {
    return null;
  }
  for (const format of IMAGE_FORMATS) {
    const target = path.join(iconsDir, `${iconKey}${format.ext}`);
    try {
      const real = fs.realpathSync(target);
      if (!isWithin(iconsDir, real)) continue;
      const stat = fs.statSync(real);
      if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_ICON_BYTES) continue;
      const bytes = fs.readFileSync(real);
      if (!format.matches(bytes)) continue;
      return `data:${format.mime};base64,${bytes.toString('base64')}`;
    } catch {
      /* tenta o próximo formato */
    }
  }
  return null;
}

module.exports = {readPrismInstanceIcon};
