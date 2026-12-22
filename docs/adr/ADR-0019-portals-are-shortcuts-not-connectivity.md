# ADR-0019: Portale sind Abkürzungen, kein Beitrag zur Erreichbarkeit

**Status:** Accepted
**Date:** 2026-07-30
**Deciders:** Claude Code (autonome Session)
**Betrifft:** #596 · nutzt ADR-0017 (Effekt-Kanal) · berührt ADR-0008 (Pathfinding) **nicht**

## Kontext

Ein Tester schlug Portale zwischen Räumen vor (#596). Die naheliegende Umsetzung — Portale als
zusätzliche Kanten im Navigationsgraphen — wäre die teuerste und riskanteste Variante gewesen,
und zwar direkt neben zwei Softlocks, die diese Overhaul-Welle gerade erst geschlossen hat:

- **#616:** Zombies landeten in Wand-Tiles, `findPath` verweigert einen nicht begehbaren Start,
  die Welle endete nie.
- **#621:** Der Map-Generator validierte Erreichbarkeit mit Türen als passierbar, das NavGrid
  behandelt eine geschlossene Tür als Wand. Auf Seed 4242 waren 3 von 7 Spawnpunkten
  unerreichbar und der Boss stand hinter einer Tür, zu der niemand routen konnte.

Beide Fehler hatten dieselbe Form: **die Erreichbarkeitsannahme des Generators und die des
Laufzeit-NavGrids gingen auseinander.** Ein Portal, das im Graphen zählt, fügt genau dort eine
dritte Annahme hinzu — und A* routet einen *Punkt*, während ein Körper eine Breite hat (die
bekannte Hivemind-Grenze: 112 px Körper, 96 px Korridor).

## Entscheidung

**Portale sind spielerseitige Abkürzungen ohne jeden Beitrag zur Konnektivität.**

1. **Die Karte muss OHNE Portale voll begehbar sein.** Das ist die Invariante, nicht ein Ziel.
   `placePortals()` läuft als letzter Schritt der Generierung und **mutiert das Tile-Grid nicht**
   — Vorbild ist `placePoisonPuddles`, nicht `placeFurniture` (das benutzt das Grid als
   Belegungsspeicher und macht Tiles solide). Flood-Fill, `validateReachability` und A* bleiben
   unangetastet und müssen von Portalen nichts wissen.
2. **Zombies ignorieren Portale.** Kein A*-Eingriff, keine neue Kantenart, keine
   Clearance-Rechnung. Ein Portal kann dem Spieler einen Weg abkürzen, aber kein Softlock
   erzeugen.
3. **Eigener PRNG-Strom.** `portalRng = new Mulberry32((seed ^ 0x504F5254) >>> 0)`, wie die
   Sektoren einen haben. Aus dem Haupt-Strom zu ziehen hätte jede spätere Ziehung verschoben und
   die Pfützen, Lichter und Türen **jedes bestehenden Seeds** still verlagert.
4. **Ein Entity pro Paar, kein `TransformStore`.** Der geteilte Cooldown lebt damit an genau
   einer Stelle, und ein Portal taucht in keinem `query(TransformStore, …)`-Scan als bewegter
   Körper auf — die Falle, die #613 für Server-Lichter dokumentiert hat.
5. **Im Multiplayer server-autoritativ, Client-System solo-only.** Siehe unten.

## Warum das Client-System in `getSoloOnlySystems()` gehört

Der ursprüngliche Plan sagte „serverseitig registrieren, **nicht** in die Solo-Only-Liste" und im
nächsten Satz „Positionssprung kommt über den Snapshot". Beides zusammen geht nicht:

- Läuft das Client-System im MP weiter, bewegt es den Spieler lokal, und der nächste Snapshot
  überschreibt das mit der Server-Position. Zwei Autoritäten für dieselbe Größe.
- Und es feuert `portal:used` lokal, **zusätzlich** zum relayten Effekt aus dem Kanal — ein
  Sprung, zwei Blitze und zwei Töne. Das ist die #610-Falle wörtlich, dieselbe, die
  `DeployableSystem` und `ExplosiveBarrelSystem` in diese Liste gebracht hat.

Also: Client-System solo-only, Server besitzt den Sprung, Position kommt per Snapshot,
Präsentation über den Effekt-Kanal (ADR-0017) für **alle** Spieler — auch für den, der nur
zusieht.

**Daraus folgt eine Korrektheits-Anforderung an die Platzierung, keine spielerische:**
`state-sync.ts` snappt den lokalen Spieler erst oberhalb von `CORRECTION_SNAP_THRESHOLD`
(50 px); darunter lerpt es 100 ms lang — ein Portalsprung sähe dann aus wie ein Rutsch durch die
Wände dazwischen. Ein Paar muss deshalb weiter auseinander liegen als diese Schwelle. Die Regel
„beide Enden in verschiedenen Räumen" garantiert das strukturell (≥ ~3 Tiles), und
`PORTAL_MIN_PAIR_DISTANCE_PX_FLOOR` macht sie im Code durchgesetzt und im Test **gegen die
importierte Client-Konstante** prüfbar.

Das war ein echter Befund: die erste Fassung dieses Tests war **blind**. Sie prüfte über den
Sweep generierter Karten, ob die Distanz reicht — und blieb grün, als
`PORTAL_MIN_PAIR_DISTANCE` per Mutation auf 1 gesetzt wurde, weil die Raum-Regel den Abstand
ohnehin erzwingt. Ein Fixture, in dem der Fehlerfall nicht auftreten kann, macht die Assertion
wertlos. Die tragende Prüfung ist jetzt der Konstanten-Vergleich, und der wird rot, wenn jemand
die Client-Schwelle anhebt.

## Alternativen

| Alternative | Warum nicht |
|---|---|
| **Portale als NavGrid-Kanten** (Zombies nutzen sie) | Fügt eine dritte Erreichbarkeitsannahme genau dort ein, wo #616 und #621 aus zwei divergierenden entstanden. A* routet einen Punkt, Körper haben Breite; ein Zombie, der ein Portal „nimmt", braucht Teleport-Semantik im Pathfinding. Hoher Aufwand, hohes Softlock-Risiko, kein Spielwert für den Vorschlag. |
| **Portale ersetzen Türen an Chokepoints** | Türen tragen Erreichbarkeit (#621) — sie zu ersetzen hieße, die Invariante anzufassen. |
| **Portale erzeugen Konnektivität** (Karte darf ohne sie zerfallen) | Macht jede Portal-Regression zu einem Wellen-Softlock. Genau der Fehler, den #621 gekostet hat. |
| **Ein Entity pro Ende statt pro Paar** | Der geteilte Cooldown müsste zwischen zwei Entities abgeglichen werden — Bookkeeping, das driftet. |
| **Effekt über die vorhandenen Kinds** (`blast`/`spark`) | Ein Portal hat zwei Orte. Es gibt kein Feld für den zweiten, und ein zweiter Effekt am Ausgang wäre nicht als zugehörig erkennbar. Deshalb `x2`/`y2`. |

## Konsequenzen

**Gut:**

- Die Erreichbarkeits-Invariante bleibt eine Zeile Beweis: Portale schreiben keine Tiles.
  `npm run test:sim` (100-Seed-Rotations-Fuzz) und der 30-Seed-Placement-Fuzz prüfen sie durch
  **dasselbe NavGrid, das das Spiel baut** — nicht durch den Flood-Fill des Generators, der den
  blinden Fleck von #621 geteilt hätte.
- Kein bestehender Seed hat sich verschoben (Layout-Digest 3 Seeds × 3 Themes vor/nach
  byte-identisch, per `git stash` gegen den Vor-Zustand gemessen; die Werte stehen als Golden im
  Test).
- Der Effekt-Kanal trug die neue Art ohne Protokoll-Umbau — ADR-0017 hat sich bezahlt.

**Kosten / offen:**

- **Ein Mitspieler-Sprung rutscht.** Entfernte Spieler laufen durch den
  `InterpolationBuffer` (100 ms Delay) und snappen nie; ein Teammate-Hop rendert also als
  100-ms-Gleiten quer über die Karte. Der Blitz an beiden Enden erklärt es, aber die Bewegung
  selbst ist nicht korrekt inszeniert. Bewusst offen gelassen — die Alternative wäre eine
  Teleport-Erkennung im Interpolationspuffer, dieselbe Heuristik, die für Bosse existiert
  (`BOSS_TELEPORT_JUMP_SQ`) und die ADR-0017 für Effekte gerade verworfen hat.
- **Der Nachbar-Filter der Platzierung greift auf realen Karten nie** (über 90 generierte Karten
  gemessen: Abschalten ändert kein Ergebnis). Er bleibt, weil er einen echten Fall abdeckt, den
  BSP-Layouts selten produzieren — geprüft wird er deshalb an einem konstruierten Gitter.
- Portale variieren mit dem **Theme**, nicht nur mit dem Seed, weil Lichter und Pfützen (beide
  theme-abhängig) als belegte Tiles eingehen. Konsistent mit den Pfützen, und MP synchronisiert
  über Seed **und** Welle, aus der das Theme folgt.
