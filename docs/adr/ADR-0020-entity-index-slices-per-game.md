# ADR-0020 — Ein Abschnitt des Entity-Index-Raums pro Spiel

- **Status:** Angenommen
- **Datum:** 2026-07-30
- **Kontext-Issue:** #623 (P1), Refs #600, #607, #613

## Problem

Komponenten-Stores sind Modul-Singletons (`ComponentStore` je Komponente, gesammelt in
`components/registry.ts`). Jedes Spiel baut aber seine eigene `World` und damit seinen
eigenen `EntityManager` — und der zählt Indizes **bei null** los.

Zwei gleichzeitige Multiplayer-Räume vergeben damit **dieselben Entity-Ids**. Die Folgen
sind keine Theorie, sondern messbar (`entity-slices.test.ts`, Mutation belegt):

- Der Spieler von Raum B liegt in derselben Store-Zeile wie der von Raum A und
  überschreibt ihn.
- Räumt Raum A auf — Kartenrotation, Wellenwechsel, Spieler verlässt den Raum —, löscht
  `World.flushDestroyed()` die Komponenten von Raums B Entities mit.

Aufgefallen ist es in `server-game-instance.test.ts`: ein Licht-Eintrag aus einem früheren
Test kollidierte mit der Spieler-Id des frischen Tests und die Rotation löschte den Spieler
(`expected undefined to be 912`). Das ist **kein** neuer Fehler durch #613 — Barrikaden,
Türen, Fässer und Hazards machen es seit Sprint 34 genauso; #613 hat den Mechanismus nur
sichtbar gemacht.

Dass es in Produktion noch nicht aufgefallen ist, liegt daran, dass beide Räume ihre
Entities in ähnlicher Reihenfolge anlegen und Rotation selten ist. **Das ist Glück, keine
Eigenschaft.**

## Entscheidung

Jedes Spiel bekommt einen **disjunkten Abschnitt des Index-Raums**. `EntityManager` nimmt
`indexBase` und `indexCapacity`; `ServerGameInstance` fordert beim Bau einen Abschnitt an
(`allocateEntitySlice()`) und gibt ihn in `destroy()` zurück.

Zwei Details, die die Umsetzung billig halten:

1. **Die Buchhaltungs-Arrays bleiben lokal indiziert** (`local = absolut − indexBase`).
   Nur die gepackte Id ist absolut. Ein Raum mit hoher Basis legt damit *kein* Array mit
   65 000 Löchern an — das wäre in V8 ein Dictionary-Array und hätte `isAlive` im
   Hot Path verlangsamt.
2. **Die Kapazität ist eine harte Kante, kein Umlauf.** Läuft ein Abschnitt über, wirft
   `create()`. In den Nachbarabschnitt zu rutschen wäre genau die stille Kollision, die
   dieser Mechanismus verhindern soll.

Dimensionierung: 20 Index-Bits ergeben 1 048 576 Indizes. Der Spitzenbedarf eines Raums
liegt bei einigen Tausend (500 gepoolte Zombies, 500 gepoolte Projektile, Items, Türen,
Barrikaden, Lichter, Möbel, Portale, Behälter, vier Spieler), also sind **8192 Indizes pro
Raum** rund vierfache Reserve und ergeben **128 gleichzeitige Spiele** — 512 Spieler bei
vier pro Raum, weit jenseits dessen, was ein selbstgehosteter Server tragen soll.

## Verworfene Alternativen

**Stores in die `World` ziehen** (`world.store(XStore)`). Das ist die saubere Lösung und
behebt zusätzlich das *Leck* — ein Store, der nie geleert wird, trägt heute weiter Daten
über Spiele hinweg. Sie berührt aber jede Datei, die einen Store importiert, und damit
~210 Testdateien. Der Nutzen gegenüber dieser Entscheidung ist genau dieses Leck; der
Kollisionsfall ist hier vollständig behoben. Bleibt als Option, wenn das Leck zum Problem
wird.

**Ein Prozess pro Raum.** Löst es auf Deployment-Ebene und kostet den geteilten Zustand
(Lobby, Highscores, Sockets). Für einen selbstgehosteten Server unverhältnismäßig.

**Global geteilter Index-Allokator** (alle `EntityManager` ziehen aus einem Topf). Wäre
ohne Kapazitätsgrenze, macht aber die lokalen Arrays sparse — genau der Punkt, den
Entscheidung (1) vermeidet.

## Konsequenzen

- Zwei gleichzeitige Räume können sich nicht mehr überschreiben. Belegt durch drei Tests,
  die mit entferntem Fix rot werden (`allocateEntitySlice` auf 0 → 4 von 6 rot).
- **Ein `ServerGameInstance`, der nicht `destroy()` bekommt, verliert seinen Abschnitt.**
  Nach 128 solchen Räumen startet kein Spiel mehr — mit einer Fehlermeldung, die genau das
  sagt. Das ist Absicht: ein Leck soll knallen, nicht stillschweigend recyceln.
- Der Standard bleibt `indexBase = 0` über den gesamten Raum. Client, Solo-Spiel und
  Balance-Sim laufen unverändert, jede vorhandene Id-Erwartung bleibt bitgleich.
- Das *Leck* (Store-Zeilen ohne Aufräumen) bleibt offen und ist weiterhin durch
  `resetAllComponentStores()` (#607) plus die Registry-Vollständigkeitsprüfung abgedeckt.
