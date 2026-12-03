import {createRequire} from 'node:module';
import type {PackContext} from '../src/platform/api';
import {setActivePackContext} from '../src/platform/pack-store';

const require = createRequire(import.meta.url);
const {buildPackContext} = require('../electron/lib/pack-registry.cjs') as {
  buildPackContext(packId?: string): PackContext;
};

setActivePackContext(buildPackContext('all-the-mons'));
