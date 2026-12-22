# ADR-0017: Server→Client Presentation Effects

**Status:** Accepted
**Date:** 2026-07-30
**Deciders:** Claude Code (autonome Session)
**Betrifft:** #610, #613 · erweitert ADR-0006 (Netzwerk-Protokoll)

## Kontext

Der Multiplayer hat **kein Event-Relay** — und das ist Absicht. Gameplay-Events serverseitig
einzusammeln und an Clients zu schicken hieße, zwei Wahrheiten zu pflegen: den Snapshot und den
Event-Strom. Sie driften auseinander, sobald ein Paket verloren geht.

Die etablierte Antwort lautet: **Zustand clientseitig aus Snapshot-Deltas ableiten.** So läuft
`BossVisual` → `synthesizeBossEvents` (Phase 4) und `hordePhase` → `synthesizeHordeEvents`
(Phase 5c).

Diese Antwort hört bei einer Klasse von Ereignissen auf: solchen, die **keinen Zustand
hinterlassen**. Bei einem Mitspieler, der eine Granate wirft, ein Item einsammelt oder auf eine
Mine tritt, sah man im MP **nichts** — kein Ring, kein Ton, keine Partikel (#610). Ebenso
funkte eine defekte Lampe nur clientlokal, konnte dort aber gar keinen Schaden anrichten (#613).

**Warum eine Heuristik auf verschwundene Entities nicht reicht** (das war der naheliegende Weg,
und er ist verworfen):

- Der Removal-Zweig von `syncItems` feuert für **Pickup und TTL-Ablauf identisch**. Ein Item, das
  einfach verfällt, würde denselben Sammel-Sound erzeugen wie ein aufgesammeltes.
- Der Zweig von `syncGrenades` feuert auch dann, wenn `rotateMap()` Granaten wegräumt — der
  Blast würde auf der **neuen** Karte gezeichnet, direkt nach dem Fade.
- Exploder-Tod, Launcher-Splash, die Bombe und `light:sparked` hinterlassen **überhaupt keine**
  Entity. Für die bräuchte man das Feld ohnehin — man würde also beide Mechanismen bezahlen.

## Entscheidung

**Ein additives, gedeckeltes Snapshot-Feld für zustandslose Präsentations-Ereignisse.**

Daraus folgt die Regel, die für alles Weitere gilt:

> **Zustand, der über Snapshots überlebt → clientseitig ableiten.
> Einmal-Ereignisse ohne Zustand → im `effects`-Feld mitschicken.
> Gameplay-Events niemals relayen.**

### Protokoll (`src/shared/network/protocol.ts`)

```ts
type SnapshotEffectKind = 'explosion' | 'blast' | 'pickup' | 'spark' | 'trap' | 'distract';
interface SnapshotEffect { kind: SnapshotEffectKind; x: number; y: number; r?: number; id?: string; by?: number }
GameStateSnapshot.effects?: SnapshotEffect[]   // Key fehlt, wenn nichts passiert ist
MAX_SNAPSHOT_EFFECTS = 24
EFFECT_MERGE_DIST = 32
```

Additiv und optional: alte Clients ignorieren den Key. Kein Zod-Change — `network/schemas.ts`
validiert nur client→server.

### Server (`src/server/game/server-effect-collector.ts`)

`ServerEffectCollector` abonniert `explosion:visual`→`explosion`, `grenade:exploded`→`blast`,
`item:picked`→`pickup` (`id`=itemType, `by`=playerEntityId), `light:sparked`→`spark`,
`deployable:triggered`→`trap`, `deployable:distract`→`distract`.

- **`barrel:exploded` absichtlich nicht.** Dasselbe Fass emittiert am gleichen Ort schon
  `grenade:exploded`; beides zu relayen verdoppelt Partikel und Screen-Shake.
- **Koaleszieren** bei gleichem `kind`+`id` innerhalb `EFFECT_MERGE_DIST`, größeres `r` gewinnt.
  Eine Schrotladung in eine Fässergruppe schickt sonst ein Dutzend deckungsgleicher Ringe.
- **Überlauf verwirft hinten**, damit das ursächlich **erste** Ereignis überlebt.

### ⚠️ `getSnapshot()` bleibt nebenwirkungsfrei

`pending` ist ein Lesen, `flush()` das Schreiben. Der Balance-Sim-Harness ruft `getSnapshot()`
**mehrfach pro Tick** (`sim-harness.ts:390,518,531`); ein konsumierender Getter würde die Effekte
dem ersten Aufruf geben und die übrigen aushungern. Die Tick-Schleife flusht genau einmal, nach
dem Broadcast — und **unbedingt**, auch ohne Listener, damit ein Headless-Lauf nicht bis zum
Cap aufläuft. `reset()` bei `rotateMap()` und `destroy()`.

### Client (`state-sync.ts`)

`replayServerEffects(snapshot)` als **letzte** Anweisung in `applySnapshot()` — Weltzustand
zuerst, Präsentation danach. Emittiert die **bestehenden** Event-Namen, sodass `create-effects.ts`
im MP unverändert aufleuchtet und es keine zweite Verdrahtung zu pflegen gibt.
`lastEffectTick`-Guard gegen doppelte oder umsortierte Zustellung: `startMultiplayerSession()`
kann einen zweiten `state`-Listener registrieren, und ein zweimal zugestellter Snapshot würde
jeden Blast verdoppeln. In `reset()` zurückgesetzt, weil eine neue Sitzung den Tick-Zähler
neu beginnt.

### #613 — Funken server-autoritativ

Der Server bekommt `LightSourceStore`, erzeugt Licht-Entities aus `tileMap.lightSources` und
registriert `BrokenLightSparkSystem`.

- **Nur `LightSourceStore`, kein `TransformStore`.** Das System liest `worldX`/`worldY` aus der
  eigenen Komponente; ein Server-Licht mit Transform tauchte in künftigen
  `query(TransformStore, …)`-Scans als bewegter, kollidierender Körper auf.
- **Clientseitig bleibt das System in der Solo-Only-Liste.** Sonst verteilt der Client lokal
  Schaden, den der nächste Snapshot überschreibt — der HP-Einbruch feuert aber `player:damaged`
  und damit Blut, Vignette und Trefferton für eine Gefahr, die niemanden verletzen kann. Genau
  die Falle, die #613 beschreibt.
- Licht-**Schalten** bleibt clientlokal und kosmetisch (das Funken-System ignoriert `active`).

### ⚠️ Die Falle, die mit dem Kanal kommt

Sobald der Relay lebt, muss **jedes clientseitige System, das ein relayed Event emittiert**, im
Multiplayer abgeschaltet sein — sonst feuert der Client es zweimal. `DeployableSystem` und
`ExplosiveBarrelSystem` emittieren beide `grenade:exploded` und fehlten in
`getSoloOnlySystems()`: **eine Mine hätte doppelt geknallt.** Beide sind jetzt in der Liste, und
`solo-only-systems.test.ts` behauptet die Mitgliedschaft für jedes relay-relevante System
(per Mutation belegt: beide Einträge entfernt ⇒ zwei rote Fälle).

## Bandbreite

~40 B/Eintrag, typisch ~0,3 Einträge/Snapshot ≈ **0,25 kB/s**. Die Bombe einmalig ≤ ~1 kB.
Pathologische Obergrenze 24 × 52 B × 20 Hz ≈ 25 kB/s — gegen ~70 kB/s, die ein 40-Zombie-Snapshot
schon kostet. Kein Key, wenn nichts passiert.

## Konsequenzen

**Positiv**

- Mitspieler-Aktionen sind im MP endlich wahrnehmbar; SP und MP nutzen denselben
  Effekt-Wiring-Pfad.
- Umgebungsschaden ist server-autoritativ und damit echt statt kosmetisch.
- Der Kanal ist erweiterbar: ein neues Einmal-Ereignis ist ein neuer `kind` plus ein
  `case` im Replay.

**Negativ / Risiko**

- Zwei Stellen müssen im Gleichschritt bleiben: der `kind` beim Sammler und der `case` beim
  Replay. Ein `kind` ohne `case` fällt still durch.
- Jedes neue relayed Event verlangt die Prüfung, ob ein clientseitiges System es ebenfalls
  emittiert — sonst doppelt. Der Guard-Test ist die Bremse, aber er kennt nur die Systeme, die
  jemand eingetragen hat.
- Effekte sind **nicht** zuverlässig: geht ein Snapshot verloren, ist der Effekt weg. Das ist
  akzeptiert — es sind Präsentations-Ereignisse, kein Zustand. Nichts Spielrelevantes darf je
  von ihnen abhängen.

## Alternativen

| Alternative | Verworfen weil |
|---|---|
| Heuristik auf verschwundene Entities | Kann Pickup nicht von TTL-Ablauf und Detonation nicht von Rotations-Aufräumen unterscheiden; deckt die zustandslosen Fälle gar nicht ab. |
| Vollständiges Event-Relay | Zweite Wahrheit neben dem Snapshot, driftet bei Paketverlust. Genau das verbietet ADR-0006. |
| Eigener unreliable Channel | Socket.IO über WebSocket ist reliable-ordered; ein zweiter Transport für 0,25 kB/s lohnt nicht. |
| Effekte im Snapshot als Zustand mit TTL | Macht Einmal-Ereignisse zu Zustand und damit zu etwas, das mehrfach angewandt werden kann. |
