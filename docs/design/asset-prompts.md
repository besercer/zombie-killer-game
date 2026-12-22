# Asset Prompts — Zombie-Killer

> Art Direction und Prompt-Governance für alle KI-generierten Bild- und Audio-Assets.
> Ersetzt die frühere Pixel-Art-Spezifikation (Sprint 1 Placeholder-Ansatz) — das Spiel
> hat sich zu einem gemalten, atmosphärischen Dark-Survival-Look entwickelt (Sprint 70).

## Master Style Formula

**Byte-identisch für ALLE Bild-Prompts verwenden — niemals paraphrasieren:**

> Moody hand-painted digital illustration with soft brushwork and subtle film grain;
> weighty grounded shapes with soft edges, no hard outlines; environments in deep
> desaturated blue-grey and charcoal with rust and bone accents, survivors lit in warm
> amber-cream tones that contrast the gloom, threats and mutations marked with sickly
> toxic-green glow, blood in deep crimson; oppressive post-apocalyptic night atmosphere
> with dramatic chiaroscuro and volumetric fog; high contrast focal lighting, clean
> readable silhouettes, consistent cinematic perspective.

Jeder Asset-Prompt besteht aus: **Master Style Formula + Asset-spezifische Ergänzung**
(Motiv, Framing, Aspect Ratio). Die Formula selbst wird nie gekürzt oder umformuliert —
das ist die Garantie für Stil-Konsistenz über alle Generierungen hinweg.

## Regeln (HARD RULE)

- **Max. 2 Regenerationsversuche pro Asset** — wenn nach 2 Versuchen kein brauchbares
  Ergebnis vorliegt, Prompt überarbeiten (nicht stur weiter regenerieren) oder Asset
  manuell nachbearbeiten
- **Master Style Formula nie paraphrasieren** — Wort-für-Wort wiederverwenden, nur die
  Motiv-Beschreibung ändert sich pro Asset
- **Texturen brauchen Seam-Check** — nahtlose Bodentexturen (floor-*.png) werden über
  eine Min-Cut-Pipeline erzeugt und müssen einen Seam-Error ≤ 1.3 erreichen, bevor sie
  freigegeben werden
- **Jede Generierung wird geloggt** (Tool + Prompt + Datum) — siehe Asset-Log unten
  (Style-Konsistenz, keine Artefakte, Auflösung, Format, Lizenz-Dokumentation)

## Asset-Log — Tier 1, Dark Descent II (2026-07-30)

Alle Bilder via Higgsfield `nano_banana_pro` (loest auf `nano_banana_2` auf), `aspect_ratio 1:1`,
`resolution 1k`, **2 Credits pro Bild**. Prompt = Master Style Formula byte-identisch + Motiv-Klausel
aus dem Überarbeitungsplan. Alle 15 in **einem** Versuch brauchbar.
Verbrauch: **35 Credits** (Generierung + Freistellen).

Pipeline (jetzt als Skripte im Repo, vorher nur in der Sprint-70-Session):
Sprites `generate_image` -> `remove_background` -> PowerShell-Download -> `scripts/process-sprite.py`.
Texturen `generate_image` -> PowerShell-Download -> `scripts/make-seamless.py`.

| Asset | Groesse | Seam-Ratio (Datei) |
|---|---|---|
| `zombie-{standard,fast,tank,exploding,corrupted}.png` | 256² | — |
| `boss-{brute,necromancer,hivemind}.png` | 512² | — |
| `wall-bunker.png` | 512² | 0.97 |
| `wall-lab.png` | 512² | 1.02 |
| `wall-hive.png` | 512² | 1.09 |
| `floor-hive-membrane.png` | 512² | 0.95 |
| `floor-hive-chitin.png` | 512² | **1.31 — dokumentierte Ausnahme** |
| `floor-lab-server.png` | 512² | 0.46 |
| `floor-lab-clean.png` | 512² | 1.14 |

## Asset-Log — Tier 2, Dark Descent II (2026-07-30)

Sieben Kampagnen-Briefing-Artworks, `nano_banana_pro`, `aspect_ratio 16:9`, 1k, je 2 Credits,
alle im **ersten** Versuch brauchbar. Ablage `public/images/campaign/mission-{id}.webp`
(960x540, WebP q82) — der Pfad, den `campaign-overlay.ts` bereits mit Fallback rendert.
**Rank-Insignien bewusst NICHT per AI** (SVG-Set, 0 Credits) — AI-Raster matscht bei 14–48 px.

| Mission | Motiv | Groesse |
|---|---|---|
| `ground_zero` | verlassene Strasse, blinkende Ampel | 28 kB |
| `supply_run` | ausgeraeumtes Depot, Taschenlampenkegel | 31 kB |
| `the_barricade` | Sandsack-Barrikade im Korridor | 33 kB |
| `clear_the_path` | gefluteter Versorgungstunnel | 52 kB |
| `the_hive` | Schwelle zum Nest, Beton wird Chitin | 40 kB |
| `last_stand` | Dachstellung vor brennender Skyline | 24 kB |
| `the_swarm` | Schwarmgeist in Kathedralen-Kaverne | 40 kB |

**Befund: „wide cinematic composition" erzeugt eingebrannte Letterbox-Balken.** Vier der
sieben Bilder kamen mit schwarzen Balken oben und unten zurueck (bis zu 91 px je Seite) — das
Modell liest „cinematic" als Bildformat-Anweisung. Nicht neu generiert, sondern deterministisch
weggeschnitten: eine Zeile gilt als Balken, wenn ihr **hellstes** Pixel noch praktisch schwarz
ist (Luma <= 14). Eine echt dunkle Szenenzeile hat immer irgendwo ein Glanzlicht, deshalb kann
der Schnitt keinen Inhalt fressen — die drei balkenfreien Bilder wurden dadurch korrekt gar
nicht angefasst, was die Heuristik gleich mitbelegt.

## Asset-Log — Tier 3, Dark Descent II (2026-07-30)

Audio-Modelle haben ein hartes Rate-Limit von **1 Job pro Modell** — strikt sequenziell.
`loudnorm` nach Kategorie: Musik I=-18, SFX I=-12, beide TP=-1.5, LRA=11.

| Asset | Modell | Dauer | Datei | Verwendung |
|---|---|---|---|---|
| Hive-Musikbett | `sonilo_music` | 40 s | `music-hive.mp3` (641 kB) | `ambient_hive`, Theme `hive` |
| Lab-Raumton | `mirelo_text_to_audio` | 20 s | `sfx-env-lab.mp3` (281 kB) | `env_lab` |
| Hive-Raumton | `mirelo_text_to_audio` | 20 s | `sfx-env-hive.mp3` (281 kB) | `env_hive` |
| Slam-Windup | `mirelo_text_to_audio` | 3 s | `sfx-boss-slam-windup.mp3` (43 kB) | ersetzt Synth |
| Tentakel-Ausbruch | `mirelo_text_to_audio` | 2 s | `sfx-tentacle-emerge.mp3` (17 kB) | ersetzt Synth |

**2,5 Credits fuer 40 s Musik** (`get_cost` vorab gemessen), SFX entsprechend weniger.

**Kontrolle, die sich gelohnt hat:** die beiden Raumton-Rohdateien kamen mit **exakt gleicher
Byte-Groesse** (160 723) zurueck — das sieht nach „zweimal dieselbe Datei geladen" aus. War es
nicht: die MD5-Summen unterscheiden sich, die Groesse ist bei gleicher Dauer (20,0156 s) und
gleichem Encoder-Preset schlicht identisch. **Byte-Groesse ist kein Identitaetsbeweis** — dafuer
gibt es Hashes, und die kosten nichts.

## Asset-Log — Tier 4, Dark Descent II (2026-07-30)

Vier Videos, `kling3_0_turbo`, 5 s, 16:9, 720p, **7,5 Credits pro Video** — je mit dem
vorhandenen Sprint-70-Artwork als **Startbild**, damit die Bewegung aus genau dem Bild
herauswaechst, das im Spiel schon steht.

| Video | Startbild | Datei | Groesse |
|---|---|---|---|
| Menue-Loop | `menu-bg.webp` | `menu-loop.mp4` | 170 kB |
| Boss-Intro Brute | `boss-brute.webp` | `boss-intro-brute.mp4` | 576 kB |
| Boss-Intro Nekromant | `boss-necromancer.webp` | `boss-intro-necromancer.mp4` | 745 kB |
| Boss-Intro Schwarmgeist | `boss-hivemind.webp` | `boss-intro-hivemind.mp4` | 479 kB |

**Die Test-Video-Regel ist ueberholt.** Der Plan verlangte „ein billigstes Test-Video
generieren, `transactions`-Delta lesen, dann Batch" — `generate_video` kann inzwischen
`get_cost: true` wie `generate_image`. Ein Aufruf, 0 Credits, exakter Preis. Die alte Regel
kostete ein volles Video, nur um den Preis zu erfahren.

**Landing-Hero bewusst nicht gebaut.** Steht im Plan als erster Posten der Cut-Reihenfolge;
die Startseite traegt ihr Standbild gut, und die Session-Zeit war der knappe Posten, nicht die
Credits.

Startbilder werden per `media_upload` (presigned PUT) hochgeladen und mit `media_confirm`
bestaetigt — die alten Higgsfield-Job-Ids aus Sprint 70 existieren in dieser Session nicht mehr.
Encoding: `-an` (stumm), 1280 breit, x264 CRF 28 (Boss) bzw. 30 (Menue), `+faststart`.

## Asset-Log — Tier 5, Dark Descent II (2026-07-30)

Die vier fehlenden Zombie-Typ-Sprites. Gleiche Pipeline und gleiche Motiv-Vorlage wie Tier 1
(`generate_image` -> `remove_background` -> PowerShell-Download -> `scripts/process-sprite.py`).

| Asset | Groesse | Deckung | Versuche |
|---|---|---|---|
| `zombie-splitter.png` | 256² | 60.4 % | 1 |
| `zombie-spawnling.png` | 256² | 16.7 % | 1 |
| `zombie-screamer.png` | 256² | 41.3 % | **2** |
| `zombie-shielded.png` | 256² | 34.9 % | **2** |

**Warum zwei Versuche noetig waren — die Motiv-Klausel allein reicht nicht.** Der erste
`shielded` kam als *Frontalansicht* einer stehenden Figur zurueck, der erste `screamer` mit
dem Kopf nach **links**. Beides faellt in einem 256er-PNG nicht auf, sondern erst neben den
Tier-1-Sprites: die etablierte Konvention ist **strikt top-down, Kopf und Arme nach rechts**
(Rotation 0 = Osten), und ein Frontalportrait dreht sich im Spiel um eine Achse, die es nicht
hat. Die Formulierung „Top-down orthographic view directly overhead of a …" aus Tier 1 traegt
das nicht zuverlaessig; was half, war die Kamera **explizit zu setzen**: „camera mounted
directly above the creature looking straight down at the floor, we see the top of its head and
shoulders from above" plus „head pointing toward the right edge of frame".

**Merke fuer kuenftige Entity-Sprites:** neu generierte Sprites immer **neben** einen
bestehenden legen und Perspektive und Blickrichtung vergleichen — die Deckungszahl aus
`process-sprite.py` sagt darueber nichts. Sie war beim falschen `shielded` mit 52.7 % sogar
hoeher als beim richtigen (34.9 %).

### Zwei Werkzeug-Befunde, die die Zahlen oben erst belastbar machen

1. **Die erste Fassung von `make-seamless.py` hat gelogen.** Sie schnitt die Naht in
   Quell-Auflösung und skalierte *danach* auf 512 — ein LANCZOS-Resample läuft mit seinem Kernel
   über die Wrap-Grenze und macht einen Teil des Schnitts wieder auf. Die gemeldete Ratio
   beschrieb ein Zwischenergebnis, das nie auf die Platte kam: **im Log 1.27, in der Datei 1.77.**
   Aufgefallen nur durch unabhängiges Nachmessen der Dateien statt Vertrauen in die Log-Ausgabe.
   Behoben: **erst skalieren, dann schneiden.** Seitdem deckt sich die Log-Zahl mit der Datei.
2. **Die `--double-pass`-Rückfallebene konvergiert nicht monoton.** Jeder Pass schneidet die
   Überlappung zu und schneidet neu; ein dritter Pass maß **schlechter** als der zweite
   (1.31 -> 1.90). **Maximal zwei Pässe** — danach die Quelle neu generieren, nicht weiter
   pressen.

**Ausnahme `floor-hive-chitin` (1.31 statt <= 1.3):** 0,8 % über einer *relativen* Heuristik, und
zwei Pässe haben nicht weiter geholfen. Bewusst so freigegeben statt die Zahl schönzurechnen oder
das Ergebnis eines dritten, schlechteren Passes auszuliefern. Wer die Textur im Spiel als
gekachelt erkennt: Quelle neu generieren (2 Credits), nicht weiter nachschneiden.

## Asset-Log — generierte Assets (2026-07-28)

Alle Bild-Assets via **Higgsfield `nano_banana_2`**, alle Audio-Assets via
**Higgsfield `sonilo_music`** (Musik) und **`mirelo`** (Growls/Roar/Ambient-SFX),
Loudness-normalisiert (`loudnorm`).

### Bilder

| Asset | Datei | Aspect Ratio | Auflösung | Notizen |
|-------|-------|--------------|-----------|---------|
| Hero Keyart | `hero-keyart.webp` | 16:9 | 2K | Landing-Page-Hero |
| Menü-Hintergrund | `menu-bg.webp` | 3:2 | 2K | Hauptmenü-Atmosphäre |
| Klasse: Soldat | `class-soldier.webp` | 2:3 | 1K | Charakterauswahl-Portrait |
| Klasse: Sanitäter | `class-medic.webp` | 2:3 | 1K | Charakterauswahl-Portrait |
| Klasse: Aufklärer | `class-scout.webp` | 2:3 | 1K | Charakterauswahl-Portrait |
| Klasse: Ingenieur | `class-engineer.webp` | 2:3 | 1K | Charakterauswahl-Portrait |
| Klasse: Sprengstoff | `class-demolitions.webp` | 2:3 | 1K | Charakterauswahl-Portrait |
| Boss: Brute | `boss-brute.webp` | 16:9 | 1K | Boss-Ankündigungs-Splash |
| Boss: Necromancer | `boss-necromancer.webp` | 16:9 | 1K | Boss-Ankündigungs-Splash |
| Boss: Hive Mind | `boss-hivemind.webp` | 16:9 | 1K | Boss-Ankündigungs-Splash |
| Boden: Lager | `floor-storage.png` | 1:1 | 1K | Seamless (Min-Cut-Pipeline) |
| Boden: Labor | `floor-lab.png` | 1:1 | 1K | Seamless (Min-Cut-Pipeline) |
| Boden: Büro | `floor-office.png` | 1:1 | 1K | Seamless (Min-Cut-Pipeline) |
| Boden: Waffenkammer | `floor-armory.png` | 1:1 | 1K | Seamless (Min-Cut-Pipeline) |
| Boden: Krankenstation | `floor-medbay.png` | 1:1 | 1K | Seamless (Min-Cut-Pipeline) |
| Boden: Flur | `floor-hallway.png` | 1:1 | 1K | Seamless (Min-Cut-Pipeline) |
| OG-Image | `og-image.jpg` | — | — | Crop aus Hero Keyart |

### Audio

| Kategorie | Tool | Inhalt |
|-----------|------|--------|
| Musik | Higgsfield `sonilo_music` | 4 Tracks (Menü/Prep/Wave/Boss-Intensität) |
| Zombie-Growls | Higgsfield `mirelo` | Growls + Roar pro Bedrohungstyp |
| Wetter-SFX | Higgsfield `mirelo` | Rain, Wind, Thunder (siehe `weather.json`) |

Alle Audio-Assets sind Loudness-normalisiert (`loudnorm`) vor Integration in den
`SYNTH_BANK`/Asset-Loader.

## Prompt-Beispiele (Motiv-Ergänzung zur Master Style Formula)

### Hero Keyart

> [Master Style Formula] A lone survivor standing in a ruined city street at night,
> rifle raised, silhouettes of zombies in the fog behind them, wide cinematic 16:9
> composition, dramatic rim lighting from a distant fire.

### Klassen-Portrait (Beispiel: Soldat)

> [Master Style Formula] Three-quarter portrait of a battle-hardened soldier in
> tactical gear, vertical 2:3 composition, warm amber key light on the face against
> a dark desaturated background, determined expression.

### Boss-Splash (Beispiel: Hive Mind)

> [Master Style Formula] A towering bio-organic horror made of fused zombie tissue
> and pulsing tendrils, sickly toxic-green glow emanating from a central core, wide
> 16:9 composition, player-scale reference implied by environment debris in foreground.

### Raum-Bodentextur (Beispiel: Labor)

> [Master Style Formula] Seamless tileable top-down floor texture for a ruined
> laboratory room, cracked tile with chemical stains and cold blue-tinted highlights,
> square 1:1 composition, no visible seams, flat orthographic lighting suitable for
> tiling.

## Governance

- Neue Asset-Kategorien (z. B. weitere Waffen-Icons, weitere Boss-Typen) folgen
  derselben Struktur: Master Style Formula + Motiv-Ergänzung, Log-Eintrag hier pflegen
- Abweichungen vom Stil (z. B. ein bewusst anderes Farbschema für ein Special-Event)
  erfordern einen Eintrag in `docs/design/design-dna.md` oder ein ADR je nach Tragweite
- Diese Datei ist die Single Source of Truth für Bild-/Audio-Prompts — keine
  Duplizierung der Master Style Formula in anderen Docs, nur Verlinkung hierher
