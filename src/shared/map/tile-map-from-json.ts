import { GameMapDataSchema } from './game-map-schema';
import { TileMap } from './tile-map';

/**
 * Build a TileMap from untrusted JSON, validating it first. Throws ZodError on
 * invalid data.
 *
 * This used to be `TileMap.fromJSON()`. A static method cannot be tree-shaken
 * away from the class that carries it, so every client bundle imported the map
 * schema — and with it zod — even though the client only ever builds maps from
 * the procedural generator via `new TileMap(mapData)` and never parses JSON at
 * all (#622). As a free function it is reachable only from the code that
 * actually needs it: the server, and tests with hand-authored fixtures.
 */
export function tileMapFromJSON(json: unknown): TileMap {
  return new TileMap(GameMapDataSchema.parse(json));
}
