// Espécies efetivas do jogo: Cobblemon base + provedores (JARs em ordem alfabética, datapacks ZIP OpenLoader, pastas de dados).
import fs from 'node:fs';
import path from 'node:path';
import {speciesSlug} from './compat-catalog.mjs';
import {mergeSpecies} from './guide-data.mjs';
import {classifyProviderEntries, collectDirectoryProviders, collectJarProvider, parseJsonBytes, sha256, unzipSelected} from './jar.mjs';
import {collectZipDataProviders, findCobblemonJar} from './pack-sources.mjs';

/** Lança Error se o JAR do Cobblemon não for exatamente o fixado no manifesto. */
export function loadMergedSpecies({instance, modsDirectory, jars, pinnedCobblemonSha256}) {
  const cobblemonJar = findCobblemonJar(modsDirectory, jars);
  const cobblemonFile = path.join(modsDirectory, cobblemonJar);
  if (sha256(fs.readFileSync(cobblemonFile)) !== pinnedCobblemonSha256)
    throw new Error('o JAR do Cobblemon não é o fixado no manifest.json do perfil');

  const baseSpecies = {};
  for (const [name, bytes] of Object.entries(unzipSelected(cobblemonFile, (entry) => /^data\/cobblemon\/species\/.+\.json$/.test(entry)))) {
    baseSpecies[speciesSlug(name)] = parseJsonBytes(bytes, name);
  }
  const providers = jars
    .filter((name) => name !== cobblemonJar)
    .sort()
    .map((jar) => classifyProviderEntries(collectJarProvider(path.join(modsDirectory, jar)), jar));
  providers.push(...collectZipDataProviders(instance));
  providers.push(...collectDirectoryProviders(instance));
  return mergeSpecies(baseSpecies, providers);
}
