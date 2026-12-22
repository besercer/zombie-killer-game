# Zombie-Killer

Kooperativer 2D-Top-Down-Zombie-Survival-Shooter fuer 1–4 Spieler im Browser.
Endlos-Wellenmodus mit progressiver Schwierigkeit, Shop-System und Multiplayer via WebSocket.

## Spielen

### Steuerung

| Aktion | Taste |
|--------|-------|
| Bewegen | W / A / S / D |
| Zielen | Maus |
| Schiessen | Linke Maustaste |
| Granate werfen | G |
| Nachladen | R |
| Waffe wechseln | 1 / 2 / 3 / 4 |
| Interagieren (Barrikade reparieren / Revive) | E |
| Pause | ESC |

### Solo

Spiel starten, Zombies toeten, Geld verdienen, Waffen im Shop kaufen.
Dein Highscore wird am Ende gespeichert (Nickname, Welle, Kills, Accuracy).

### Multiplayer (2–4 Spieler)

1. **Erstellen:** Ein Spieler erstellt eine Lobby (optional oeffentlich) und teilt den 6-stelligen Room-Code
2. **Beitreten:** Andere geben den Code ein, oder nutzen den Raum-Browser fuer oeffentliche Raeume
3. **Ready:** Alle Spieler druecken "Ready"
4. **Start:** Der Host startet das Spiel

Wenn der Host disconnected, wird automatisch ein neuer Host gewaehlt (Host Migration).
Tote Spieler koennen von Teammates wiederbelebt werden (E-Taste, 3 Sekunden, 64px Reichweite).
AFK-Spieler werden nach 2 Minuten gewarnt und nach 3 Minuten gekickt.

## Features

- **5 Charakterklassen:** Soldat (Nachladen/Genauigkeit), Sanitaeter (Medkit/HP-Regen), Aufklaerer (Schnell/Sichtweite), Ingenieur (Barrikaden), Sprengstoff (Explosionen/Granaten) — Details: docs/guides/character-classes.md
- **12 Waffen:** Messer, Katana (Melee) | Pistole, Wurfsterne, Shotgun, Armbrust, MG, Sniper, Raketenwerfer (Ranged) | Bananenschale, Mine, Boeller (Deployable) + Granaten mit Landemarkierung
- **9 Zombie-Typen:** Standard, Schnell, Tank, Explodierend, Corrupted (Gift-Pfuetzen), Splitter (zerfaellt in zwei Brutlinge), Brutling, Schreier (Tempo-Buff im Umkreis) und Schildtraeger (75 % Frontalschutz — Melee umgeht ihn). Jeder Typ hat ein eigenes gemaltes Sprite, leuchtende Augen und eine eigene Todesanimation
- **3 Bosse:** Brute (Slam, Charge, Enrage bei 50% HP), Necromancer (Summon, Bolt, Phase Shift) und Hive Mind (3-Phasen-Mega-Boss: Shockwave, Tentakel-Attacken, Teleport + Gift-Wolken) — ab Welle 5 alle 5 Wellen, Hive Mind ab Welle 25
- **Campaign Mode "Patient Zero":** 7 Story-Missionen in drei Akten mit Objectives, Fortschritts-HUD, eigenem Briefing-Artwork je Mission, Bonuszielen und Medaillen (Bronze/Silber/Gold) sowie einem Epilog nach dem Finale
- **Wellen-System:** Progressive Schwierigkeit, Zombie-Typen werden stufenweise freigeschaltet, Boss-Wellen mit Ankuendigung und Healthbar
- **Wellen-Modifikatoren:** 8 zufaellige Gameplay-Mutationen ab Welle 5 (Horde, Gepanzert, Chaotisch, Dunkelheit, Tempo-Schub, Schwarm, Berserker, Verstaerkt) fuer abwechslungsreiche Wellen
- **Wetter-Events:** Regen, Sturm (mit Blitzeinschlaegen) und Blackout als atmosphaerische Wellen-Modifikatoren mit eigenem Sound- und Sicht-Effekt
- **Schwierigkeitsgrad:** Leicht / Normal / Schwer / Extrem / Albtraum (5 Stufen, beeinflusst HP, Anzahl, Geschwindigkeit, Loot, Munition) — Albtraum wird ab Welle 20 auf Extrem freigeschaltet
- **Achievements:** 23 Erfolge ueber Kategorien wie Kills, Wellen, Genauigkeit, Boss, Kampagne, Ausruestung, Multiplayer und Fun, mit Fortschrittsanzeige und geheimen Achievements
- **Tages-Challenges:** 18 taegliche Herausforderungen mit Geld-Belohnung bei Erfuellung
- **Kill-Streaks:** UT99-Style Ansagen (Double Kill → God Like) bei schnellen aufeinanderfolgenden Kills
- **Fog of War:** Sichtbarkeitsradius um den Spieler, Zombies ausserhalb sind unsichtbar
- **Shop:** Waffen kaufen/upgraden (5 Stufen, Ranged/Melee/Deployable Kategorien), Munition, Granaten, Medkit, Barrikaden reparieren (zwischen Wellen) — Late-Wave-Preisskalierung ab Welle 11
- **Munition:** Begrenzte Magazine + Reserve, automatisches Nachladen bei leerem Magazin, Munitionsmenge skaliert mit Schwierigkeitsgrad
- **Item-Spawns:** Munition, Granaten, Medkits und Speed-Boosts spawnen waehrend aktiver Wellen auf der Map
- **Der Abstieg (3 Themes):** Bunker (Welle 1–9), Labor (10–19) und Nest (ab 20) — je eigene Wand- und Bodentexturen, Lichtfarben, Nebeldichte und eigener Raumton; das Nest hat ein eigenes Musikbett
- **Wartungsschaechte:** Portal-Paare als Abkuerzung ueber die Karte, mit gemeinsamem Cooldown. Zombies benutzen sie nicht
- **Lootbare Behaelter:** Munitionskisten, Vorratsschraenke und Waffenstaender lassen sich per [E] oeffnen und geben typabhaengige Beute
- **Boss-Auftritte als Filmsequenz:** Kurzes Intro-Video mit Letterbox und Namenskarte je Boss, ueberspringbar und in den Einstellungen abschaltbar
- **Prozedurale Karten:** BSP-Raumalgorithmus mit 6-stelligem Seed-Code, 6 Raumtypen (Lager/Labor/Buero/Flur/Waffenkammer/Krankenstation) mit Moebeln, raumspezifischer Lichtfarbe und KI-generierten Bodentexturen pro Raumtyp, Tueren und Barrikaden, Seed im Hauptmenue eingebbar fuer Replay
- **Spielerfarbe:** 10 Farben zur Auswahl, Farbwahl in Lobby (MP) und Einstellungen (Solo)
- **Soldaten-Design:** "Stare Figur" — Beine und Torso folgen der Bewegungsrichtung, Kopf und Waffe folgen der Maus (Zielrichtung); Helm, Waffendetails und Laufanimation
- **Fadenkreuz:** Custom Crosshair-Cursor mit dynamischer Feedback-Animation
- **Audio:** Echte Musik-Soundtracks (statt prozeduraler Loops) + Zombie-Growls und Boss-Roars, 20+ prozedurale Sound-Effekte, Melee-Impact-Sounds, Schrittgerausche, raumtyp-spezifische Ambiente-Sounds (Tropfen, Brummen, Wind), Wetter-Sounds (Regen, Wind, Donner), dynamische Musik-Intensitaet (Zombie-Naehe + HP), separate Lautstaerke-Regler (Master/Effekte/Musik)
- **KI-generiertes Artwork:** Kreatur-Sprites (12), Wand- und Bodentexturen je Theme, Hauptmenue-Artwork mit bewegtem Hintergrund, Kampagnen-Briefings, Landing-Page-Visuals, Klassen-Portraits und Boss-Splash-Art — alle nach einer festen Style-Formel, dokumentiert in docs/design/asset-prompts.md
- **VFX:** Partikel (Blut, Muzzle Flash, Explosionen, Boss-Effekte, Melee-Slash, Staub, Bremseffekt), Screen Shake, Damage Numbers, Hitmarker, Hit-Stop bei Treffern, Knockback, Leichen-Silhouetten, Einschussloecher, Blut-Wandspritzer, Ricochet-Funken, Letzter-Zombie Triumph (Slow-Mo + Zoom)
- **Gore-System (3 Stufen):** Aus / Leicht / Brutal — Blutlachen, Vignette-Effekt, Blutspuren, verstaerkte Partikel (stufenweise konfigurierbar)
- **Dunklere Atmosphaere:** Entsaettigte Farbpalette, Ambient-Overlay, Truemmer und Staub
- **HUD:** HP, Munition, Welle, Geld, Team-Panel, Ping-Anzeige, Boss-Healthbar, Kill-Streak-Banner, Kampagnen-Objectives
- **Leaderboard:** Sortierbar nach Welle oder Kills, Boss-Kills-Spalte, im Hauptmenue
- **Spielerprofil:** Oeffentliche Profilseite je Nickname — Stats, bevorzugte Klasse, letzte 10 Spiele
- **Post-Game-Auswertung:** Kills-pro-Welle-Balkendiagramm, Spielzeit, Klassen-Icon, Seed-Sharing (Same Map-Button)
- **Zuschauer-Modus (Spectator):** Beim Multiplayer als Zuschauer beitreten, Spieler-Wechsel 1-4, freie Kamera (F-Taste)
- **Admin-Dashboard:** Passwortgeschuetztes Backend-Panel (nur fuer Admins) — Server-Uebersicht, Nutzerverwaltung, Feedback mit CSV-Export, Schwierigkeitsverteilung
- **Sprachen:** Deutsch + Englisch, umschaltbar in den Einstellungen
- **Oeffentliche Raeume:** Rooms koennen als oeffentlich markiert werden, Raum-Browser zum Finden offener Lobbies
- **Einstellungen:** Sprache, Lautstaerke (Master/SFX/Musik), Helligkeits-Regler, VFX, Gore-Stufe, Schwierigkeitsgrad, Spielerfarbe, Farbenblind-Modus (Protanopie/Deuteranopie/Tritanopie) — im Hauptmenue und Pause-Menue
- **Benutzerkonten:** Registrieren, Anmelden, Abmelden mit Session-Cookies — Gast-Highscores werden beim Registrieren automatisch uebernommen
- **Landing Page:** Cinematisches Marketing-Layout mit Feature-Sektionen und Scroll-Animationen
- **Mobile Touch-Steuerung:** Virtueller Joystick, Touch-Buttons (Schiessen, Nachladen, Granate), responsive UI
- **Tutorial:** In-Game Steuerungshilfe mit Keybinding-Referenz
- **Structured Logging:** Request-IDs, scoped Loggers, JSON-Format fuer Server-Logs

## Deployment (Docker + Nginx)

Das Spiel laeuft als einzelner Docker-Container (Node.js-Server liefert Client + API + WebSocket).

### Voraussetzungen

- Linux-Server mit Docker + Docker Compose
- Nginx als Reverse Proxy
- Domain mit DNS A-Record auf den Server

### Schnellstart

```bash
# 1. Repo klonen
cd /opt/apps
git clone https://github.com/besercer/zombie-killer-game.git
cd zombie-killer-game

# 2. .env erstellen (Defaults sind OK)
cp .env.example .env

# 3. Container bauen + starten
docker compose up -d --build

# 4. Laeuft?
curl http://localhost:3006/health
# → {"status":"ok","uptime":...,"rooms":0}
```

### Nginx einrichten

Die fertige Config liegt unter `nginx/zombie-killer.conf`.
`zombie-killer.example.com` darin durch die eigene Domain ersetzen; der Port ist 3006.
Vor dem Livegang `impressum.html` und `datenschutz.html` ausfuellen.

```bash
# Config kopieren + aktivieren
sudo cp nginx/zombie-killer.conf /etc/nginx/sites-available/zombie-killer
sudo ln -s /etc/nginx/sites-available/zombie-killer /etc/nginx/sites-enabled/

# Testen + laden
sudo nginx -t && sudo systemctl reload nginx
```

Fuer SSL mit Let's Encrypt:

```bash
sudo certbot --nginx -d zombie-killer.example.com
```

### Update deployen

```bash
cd /opt/apps/zombie-killer-game
git pull
docker compose up -d --build
curl -s https://zombie-killer.example.com/health | jq .
```

### Konfiguration

| Variable | Default | Beschreibung |
|----------|---------|--------------|
| `HOST_PORT` | `3006` | Host-Port den Nginx anspricht (Container intern immer 3001) |
| `DB_PATH` | `/app/data/zombie-killer.db` | SQLite-Pfad im Container |
| `CORS_ORIGIN` | (leer) | Nur noetig wenn Client von anderer Domain kommt |

Die SQLite-Datenbank liegt in einem Docker Volume (`game-data`) und ueberlebt Container-Rebuilds.

Ausfuehrliches Runbook mit Rollback, Backup und weiteren Befehlen: [docs/runbooks/deploy.md](docs/runbooks/deploy.md)

## Lokale Entwicklung

Voraussetzung: Node.js 22 oder 24. (Unter Node 25+ kollidiert das eingebaute `localStorage` mit den Unit-Tests.)

```bash
# Dependencies installieren
npm ci

# Client-Dev-Server (Port 3000) + Game-Server (Port 3001) starten
npm run dev          # Vite Client (oeffnet Browser automatisch)
npm run dev:server   # Game Server (separates Terminal)

# Tests
npm run test         # Unit-Tests (Vitest)
npm run test:e2e     # E2E-Tests (Playwright, startet Vite automatisch)
npm run test:sim     # Simulations-Laeufe (Balance-Ceilings, laeuft nicht in CI)

# Code-Qualitaet
npm run lint         # ESLint
npm run typecheck    # TypeScript strict mode
```

Der Vite Dev-Server leitet `/api/*` und `/socket.io/*` automatisch an `localhost:3001` weiter (Proxy).

## Tech Stack

| Bereich | Technologie |
|---------|-------------|
| Renderer | PixiJS v8 (WebGL/Canvas) |
| Build | Vite + TypeScript (strict) |
| Game Engine | Custom ECS, Fixed-Timestep Game Loop, Spatial Hash Grid, A* Pathfinding |
| UI | HTML/CSS + Tailwind CSS (Design Tokens) |
| Audio | Web Audio API (prozedurale Synthese) |
| Server | Node.js + Express + Socket.IO (autoritativer Game-Server, 60Hz Tick, 20Hz Snapshots) |
| Networking | Client-Side Prediction + Reconciliation, Entity Interpolation, Zod Input Validation |
| Datenbank | SQLite (better-sqlite3), WAL-Modus |
| i18n | Custom Translator (de + en) |
| Deployment | Docker (Multi-Stage Build, Alpine + tini) |
| CI/CD | GitHub Actions (lint → typecheck → test → build → docker) |
| Testing | Vitest (**3205 Unit-Tests, 210 Dateien**) + Playwright (**118 E2E-Tests, alle grün in 7,7 min**) — gemessen 2026-07-30 via `npm test` bzw. `npx playwright test` |

## Projektstruktur

```
src/
├── client/          # Browser-Client (Vite-Bundle)
│   ├── audio/       # AudioManager (Web Audio API)
│   ├── game/        # Client-only Systems (Kamera, Effekte, Campaign)
│   ├── i18n/        # Translator (de + en, 608 Keys — `npm run lint:i18n`, 2026-07-30)
│   ├── input/       # Keyboard + Mouse + Touch (PointerEvents)
│   ├── landing/     # Landing Page (separates Bundle, kein PixiJS)
│   ├── network/     # ConnectionManager, StateSync, Interpolation
│   ├── renderer/    # PixiJS Rendering (Fog of War, Gore, Atmosphere)
│   ├── setup/       # Modulares Setup (create-world, create-renderer, etc.)
│   └── ui/          # HTML Overlays (Menues, HUD, Shop, Lobby, Campaign)
├── server/          # Autoritativer Game-Server
│   ├── api/         # REST API (Highscores, Stats, Auth)
│   ├── db/          # SQLite (Highscores, Stats, Users, Sessions)
│   ├── game/        # ServerGameInstance (headless ECS, 60Hz)
│   ├── network/     # Socket Handler, Room Manager
│   └── socket/      # Socket.IO Event Handling
└── shared/          # Client + Server gemeinsam
    ├── config/      # Zod-validierte JSON-Configs (Waffen, Zombies, Wellen, Shop, Difficulty, Campaign)
    ├── game/        # ECS, Systems, Entities, Components, Pathfinding
    ├── map/         # TileMap System, Procedural Map Generator (BSP + Mulberry32 PRNG)
    └── network/     # Protokoll-Typen, Socket.IO Event Maps
```

## License

[MIT](LICENSE). Sprites, Texturen, Videos, Musik und ein Teil der Soundeffekte sind KI-generiert
(siehe [docs/design/asset-prompts.md](docs/design/asset-prompts.md)).
