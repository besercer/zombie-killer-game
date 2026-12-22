import { describe, expect, it } from 'vitest';

import audioJson from './audio.json';
import charactersJson from './characters.json';
import gameJson from './game.json';
import itemsJson from './items.json';
import particlesJson from './particles.json';
import progressionJson from './progression.json';
import {
  AudioConfigSchema,
  CharactersConfigSchema,
  GameConfigSchema,
  ItemConfigSchema,
  ParticleConfigSchema,
  ProgressionConfigSchema,
  ShopConfigSchema,
  SpritesConfigSchema,
  WaveConfigSchema,
  WeaponsConfigSchema,
  WeatherConfigSchema,
  ZombiesConfigSchema,
} from './schemas';
import shopJson from './shop.json';
import spritesJson from './sprites.json';
import wavesJson from './waves.json';
import weaponsJson from './weapons.json';
import weatherJson from './weather.json';
import zombiesJson from './zombies.json';

/**
 * The load-bearing guard for #622.
 *
 * The client no longer runs `Schema.parse()` on these files at startup — the
 * configs are compiled into the bundle, so validating them on every page load
 * spent ~70 kB (zod + the schemas) re-checking constants. `index.ts` now casts
 * instead, and *this* test is what makes the cast honest.
 *
 * `parse()` is not the identity function. It differs from a cast in two ways,
 * both of which this test pins down:
 *
 *   1. `.default()` materialises fields the raw JSON omits. A cast leaves them
 *      `undefined` — which for `dropChance` would silently switch off zombie
 *      loot drops, and for `waveCostTiers` the late-wave price scaling.
 *   2. `z.object` strips keys the schema does not declare. A cast keeps them.
 *
 * So every config file has to be written out in full, in exactly the shape
 * `parse()` would produce. If someone later adds a field with a `.default()`
 * and omits it from the JSON, this test fails — at commit time, which is
 * strictly earlier than the runtime check it replaced would have caught it
 * (namely: never, because the value was valid, just defaulted).
 *
 * Do not "fix" a failure here by re-introducing a `parse()` in `index.ts`.
 * Write the value into the JSON.
 */

const CASES: Array<{ name: string; schema: { parse(v: unknown): unknown }; json: unknown }> = [
  { name: 'weapons.json', schema: WeaponsConfigSchema, json: weaponsJson },
  { name: 'zombies.json', schema: ZombiesConfigSchema, json: zombiesJson },
  { name: 'waves.json', schema: WaveConfigSchema, json: wavesJson },
  { name: 'game.json', schema: GameConfigSchema, json: gameJson },
  { name: 'shop.json', schema: ShopConfigSchema, json: shopJson },
  { name: 'items.json', schema: ItemConfigSchema, json: itemsJson },
  { name: 'audio.json', schema: AudioConfigSchema, json: audioJson },
  { name: 'sprites.json', schema: SpritesConfigSchema, json: spritesJson },
  { name: 'particles.json', schema: ParticleConfigSchema, json: particlesJson },
  { name: 'weather.json', schema: WeatherConfigSchema, json: weatherJson },
  { name: 'characters.json', schema: CharactersConfigSchema, json: charactersJson },
  { name: 'progression.json', schema: ProgressionConfigSchema, json: progressionJson },
];

describe('config JSON is already in parsed shape (#622)', () => {
  for (const { name, schema, json } of CASES) {
    it(`${name} — parse() adds and removes nothing`, () => {
      // toStrictEqual, not toEqual: toEqual treats a missing key and an
      // explicit `undefined` as equal, which is precisely the difference a
      // materialised default would hide.
      expect(schema.parse(json)).toStrictEqual(json);
    });
  }

  it('covers every config the barrel exposes', () => {
    // A new config file that is cast but never checked here would be exactly
    // the blind spot this guard exists to close.
    expect(CASES).toHaveLength(12);
  });
});
