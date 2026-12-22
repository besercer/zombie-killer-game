import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ALL_COMPONENT_STORES, resetAllComponentStores } from './registry';
import { TransformStore } from './transform';


/**
 * Anti-rot guard. A store that exists but is missing from the registry does not
 * get wiped between runs, and its stale components get handed to recycled entity
 * ids in the next game — which is subtle, silent, and cost a determinism failure
 * in the balance simulation to track down.
 */

const COMPONENTS_DIR = __dirname;
const STORE_EXPORT = /^export const (\w*Store) = new ComponentStore</gm;

function declaredStoreNames(): string[] {
  const names: string[] = [];
  for (const file of readdirSync(COMPONENTS_DIR)) {
    if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file === 'registry.ts') continue;
    const source = readFileSync(join(COMPONENTS_DIR, file), 'utf8');
    for (const match of source.matchAll(STORE_EXPORT)) {
      const name = match[1];
      if (name !== undefined) names.push(name);
    }
  }
  return names.sort();
}

describe('component store registry', () => {
  it('lists every component store defined in this folder', () => {
    const declared = declaredStoreNames();
    expect(declared.length).toBeGreaterThan(0);
    expect(ALL_COMPONENT_STORES).toHaveLength(declared.length);
  });

  it('has no duplicate entries', () => {
    expect(new Set(ALL_COMPONENT_STORES).size).toBe(ALL_COMPONENT_STORES.length);
  });

  it('wipes every store', () => {
    TransformStore.set(1, { x: 1, y: 2, rotation: 0 });
    expect(TransformStore.size).toBe(1);

    resetAllComponentStores();

    for (const store of ALL_COMPONENT_STORES) {
      expect(store.size).toBe(0);
    }
  });
});
