# ADR-0018: Config-Validierung ist ein Build-Gate, keine Laufzeitprüfung

**Status:** Accepted
**Date:** 2026-07-30
**Deciders:** Claude Code (autonome Session)
**Betrifft:** #622, folgt aus #599 · erweitert nichts, ersetzt eine implizite Annahme

## Kontext

`src/shared/config/index.ts` validierte beim Modul-Laden zwölf JSON-Konfigurationsdateien
mit zod:

```ts
export const gameConfig = GameConfigSchema.parse(gameJson);
// … elf weitere
```

Diese JSONs werden vom Bundler **einkompiliert**. Zwischen Build und Seitenaufruf kann sich
an ihnen nichts ändern — es gibt zur Laufzeit keine Quelle für Drift. Die Prüfung verifizierte
also bei jedem Seitenladen Konstanten, die zur Build-Zeit feststanden.

Gemessen am 2026-07-30 (Sourcemap-Attribution auf `dist/client/assets/game-*.js`):

| Posten | Größe |
|---|---|
| `zod-*.js` (eigener Vendor-Chunk, `modulepreload` auf der Spielseite) | 53 kB |
| `schemas.ts` im `game`-Chunk | ~11 kB |
| **Summe** | **~64 kB** |

Nach #599 hatte die Spielseite nur noch 14 kB Luft unter dem Initial-Load-Budget. Damit war
das der größte verbleibende Hebel — und die Blockade für weitere Feature-Arbeit.

Wichtig für die Bewertung: das Netzwerk-Schema (`src/shared/network/schemas.ts`) validiert
**echtes Fremd-Input** vom Client und ist von dieser Entscheidung ausdrücklich **nicht**
betroffen. Ebenso `challenges.ts` und die API-Routen — alles serverseitig.

## Entscheidung

**Die Configs werden zur Build-Zeit validiert und zur Laufzeit nur noch getypt.**

1. `index.ts` importiert die Schemas ausschließlich `import type` und castet die JSONs:
   ```ts
   type Parsed<S extends { _output: unknown }> = S['_output'];
   export const gameConfig = gameJson as Parsed<typeof GameConfigSchema>;
   ```
2. `src/shared/config/config-is-normalized.test.ts` behauptet für **alle zwölf** Dateien
   `expect(Schema.parse(json)).toStrictEqual(json)`. Dieser Test **ist** die Absicherung.
3. Die Schemas bleiben vollständig erhalten — als Typquelle, für den Guard-Test und für
   alles, was echtes Fremd-Input prüft.

### Warum ein Cast nicht ohne den Guard geht

`parse()` ist nicht die Identität. Zwei Unterschiede, die beide still zuschlagen würden:

- **`.default()` materialisiert fehlende Felder.** Vier Stellen in `schemas.ts`:
  `dropChance` (0), `dropTable` ([]), `lootGrowthPerWave` (0), `waveCostTiers` ([]).
  Ein Cast ließe sie `undefined` — das hätte Zombie-Beutedrops und die Late-Wave-Preisstufen
  lautlos abgeschaltet.
- **`z.object` entfernt unbekannte Keys.** Ein Cast behält sie.

Geprüft: alle vier Felder stehen bereits explizit in den JSONs, es war **keine** Datenänderung
nötig. Der Guard hält diesen Zustand fest. `toStrictEqual`, nicht `toEqual` — letzteres hält
einen fehlenden Key und ein explizites `undefined` für gleich, also genau den Unterschied,
den ein materialisierter Default erzeugt.

### Zwei Fallen, die dabei aufgefallen sind

**`export { type X } from './m'` ist nicht sicher erased.** Die Inline-Form ließ einen
Side-Effect-Import von `schemas.ts` im Bundle stehen — zod wurde also weiter ausgeliefert,
obwohl kein `parse()` mehr existierte (gemessen: nur 2 von 64 kB gespart). Die
Deklarationsform `export type { X } from './m'` verschwindet mitsamt Modulspezifizierer.
**Regel: in Barrel-Dateien immer `export type { … }`.**

**Eine statische Methode ist nicht tree-shakebar.** `TileMap.fromJSON()` hing das
Map-Schema an eine Klasse, die der Client benutzt — obwohl der Client seine Karten
prozedural erzeugt (`new TileMap(mapData)`) und **nie** Map-JSON parst. Rollup kann eine
statische Methode nicht von ihrer Klasse trennen. Deshalb:
`game-map-data.ts` (zod-frei: `TileType`, `parseTileChar`) / `game-map-schema.ts` (zod) /
`tile-map-from-json.ts` (freie Funktion `tileMapFromJSON`, nur Server + Tests).
**Regel: was nur ein Teil der Aufrufer braucht, gehört nicht als statische Methode an eine
geteilte Klasse.**

## Konsequenzen

**Positiv**

- Initial-Load der Spielseite 1116 → **1052 kB**, TOTAL 1200 → **1136 kB**.
- Der Fehler wird **früher** gefunden. Vorher fiel eine fehlerhafte Config zur Laufzeit im
  Browser des Spielers auf — und ein *ausgelassenes* Default-Feld fiel überhaupt nicht auf,
  weil `parse()` es stillschweigend ergänzte. Jetzt bricht die Test-Suite beim Commit.
- Die Tile-Primitive sind vom Validierungs-Layer entkoppelt.

**Negativ / Risiko**

- Wer eine Config-JSON per Hand editiert und die Tests nicht laufen lässt, bekommt keine
  Laufzeitwarnung mehr. Gegenmaßnahme: der Guard ist Teil von `npm test`, und `npm test` ist
  Teil des Commit-Gates (Projektregel „Das Gate ist vollständig oder es ist
  keins"). **Wird der Guard-Test gelöscht, ist der Cast unbelegt.** Der Test sagt das in
  seinem eigenen Kopfkommentar.
- Der Server validiert die Configs ebenfalls nicht mehr beim Start. Er liest dieselben
  einkompilierten Dateien, deckt also derselbe Guard ab.

## Alternativen

| Alternative | Verworfen weil |
|---|---|
| `parse()` nur im Dev-Build (`__ZK_DEV__`-Zweig) | Ein Zweig, der das Schema erwähnt, hält zod im Graph. Ein `await import()` geht bei einem Top-Level-`const` nicht. |
| Normalisierungs-Skript, das die JSONs mit materialisierten Defaults zurückschreibt | Wäre nötig gewesen, wenn Defaults gefehlt hätten. Messung zeigte: sie fehlen nicht. Zusätzliche Pipeline ohne Gegenwert. |
| zod nur lazy laden | Verschiebt die Bytes, löscht sie nicht — und die Configs werden beim Boot gebraucht, der Chunk läge also ohnehin im kritischen Pfad. |
| Budget einfach anheben | Genau das ist in Sprint 70 passiert (1100 → 1200) und hat das Problem eine Runde weitergeschoben. |
