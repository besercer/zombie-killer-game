# Visual & UX Overhaul — Design Specification

> Design DNA, Token-Erweiterungen, Konzepte fuer Sprint 39-43.
> Referenz fuer /game, /frontend, /qa Skills.

## Design DNA

- **Brand Personality:** Gritty, Tactical, Immersive
- **Density Mode:** Compact (game HUD — minimal screen real estate)
- **Radius Philosophy:** Sharp (2-4px) — military/tactical aesthetic
- **Motion Philosophy:** Snappy micro-interactions, no decorative animation
- **Color Strategy:** Dark desaturated base, toxic green accent, phosphor terminal glow

## Terminal-HUD Konzept (Sprint 40)

Military Terminal Look — inspiriert von CRT-Monitore in Bunker-Aesthetik.

### Visuell
- **Background:** Near-black with slight green tint (`--terminal-bg`)
- **Border:** Thin green line with corner markers (L-shaped brackets)
- **Text:** Monospace font (`JetBrains Mono`), phosphor green (`--terminal-text`)
- **Scanlines:** Subtle horizontal lines scrolling slowly (CSS pseudo-element)
- **Glow:** Soft green bloom behind text values

### Corner Markers (CSS-only)
```
+--                          --+
|   WAVE 05 | ZOMBIES: 12/40  |
+--                          --+
```
Corner markers via `::before`/`::after` pseudo-elements with border-top + border-left etc.

### HUD Panel Layout
- Top-left: Wave info + zombie counter (terminal panel)
- Top-right: Kills + Currency + Ping (terminal panel)
- Bottom-left: HP bar (integrated in terminal frame)
- Bottom-right: Weapon + Ammo + Grenades (terminal panel)
- Bottom-center: Streak banner (gold flash)
- Top-center: Boss HP bar (when active)

## Map Atmosphere (Sprint 39)

### Raumidentitaet
- Room tints: Alpha erhoet auf 0.08-0.12 (von 0.04-0.08)
- Floor details: 60% Coverage (von 35%)
- Raumtyp-spezifische Bodenmuster:
  - **Storage:** Oelflecken, Kratzer, Staub
  - **Lab:** Chemische Spuren (gruen), zerbrochenes Glas
  - **Office:** Papierfetzen, Kaffeeflecken
  - **Armory:** Metallkratzer, Huelsensplitter
  - **Medbay:** Blutflecken, medizinische Abfaelle
  - **Hallway:** Schleifspuren, Schmutz

### Wand-Texturen
- Dunklere Grundfarbe (`0x1e2826` statt `0x283230`)
- Mehr Riss-Details (2-3 pro Wandsegment)
- Moos-Patches an feuchten Stellen
- Starkerer Bevel-Effekt (highlight/shadow Kontrast)

### Tuer-Sichtbarkeit
- Dickerer Amber-Rahmen (2px statt 1px)
- Tuerblatt mit Holzmaserung (3-4 horizontale Linien)
- Schatten unter geschlossener Tuer
- **[E] Interaktions-Prompt** bei <80px Distanz
  - Terminal-Stil: gruener Rahmen + "[E]" Monospace-Text
  - Pulse-Animation (`prompt-pulse` keyframe)

### Licht-System v2
- Halo-Effekt: Weicher Glow-Kreis um Lichtquellen (12 Segmente, `LIGHT_HALO_ALPHA`)
- Flicker: `light-flicker` Keyframe auf Lichtquelle-Sprites
- Warmere Toene fuer Storage/Office
- Kaltere Toene fuer Lab/Medbay

### Moebel v2
- Kontextuelle Platzierung: Nur passende Typen pro Raumtyp (bereits implementiert)
- Mindestabstand zu Tueren: 2 Tiles
- Detailliertere Sprites: Schatten unter Moebeln (offset 2px, alpha 0.3)
- Nie in Waenden platziert (Nachbar-Tile-Check)

### Umgebungs-Storytelling
- Statische Dekorelemente (nicht interaktiv):
  - Blutflecken (existierendes DecalRenderer-System nutzen)
  - Kratzer an Waenden
  - Umgeworfene Stuehle/Tische (als Floor-Detail, kein neuer Entity-Typ)
  - Lab: Zerbrochene Reagenzglaeser (farbige Pixel-Cluster)
  - Office: Verstreute Papiere (helle Rechtecke)

## Renderer-Konstanten (neue/geaenderte)

Alle neuen Farbkonstanten in `renderer-constants.ts`:
- `ROOM_TINT_COLORS` — erhoehte Alpha-Werte pro Raumtyp
- `WALL_COLOR_*` — dunklere Wandpalette
- `FLOOR_COLOR_*` — Floor-Details-Palette
- `DECOR_COLORS` — Storytelling-Dekorelemente
- `PROMPT_DISTANCE` — Interaktions-Prompt Reichweite (80px)
- `LIGHT_HALO_*` — Lichtquellen-Halo-Parameter

## CSS Token-Erweiterungen

In `docs/design/tokens.css` hinzugefuegt:
- `--terminal-*` — Terminal-HUD Palette (bg, border, text, scanline, glow, corner)
- `--room-tint-*` — Erhoehte Raumfarben
- `--wall-*` / `--floor-*` — Map-Textur-Tokens
- `--light-*` — Licht-System-Tokens
- `--prompt-*` — Interaktions-Prompt-Tokens
- `--minimap-*` — Minimap-Farbpalette
- `--prep-*` — Prep-Phase UI-Tokens
- `--decor-*` — Storytelling-Dekorelement-Tokens

## Animation Tokens (neue Keyframes)

- `terminal-scanline` — Langsamer vertikaler Scan (CRT-Effekt)
- `terminal-flicker` — Subtiles Bildschirm-Flackern (97-99% der Zeit normal)
- `prompt-pulse` — Sanftes Pulsieren des [E]-Prompts
- `light-flicker` — Realistisches Licht-Flackern (90% stabil, kurze Drops)
- `prep-ring-pulse` — Countdown-Ring Pulsieren

## Performance-Budget

- Alle Animationen: nur `transform` und `opacity`
- Scanline: CSS pseudo-element, kein JS
- Room tints: einmalig beim Map-Build gerendert (nicht per frame)
- Floor details: statisch in TileMapRenderer (keine Animation)
- Interaction prompt: DOM-Element, CSS transition (kein Canvas)
- Minimap: Canvas 120x80px, 4Hz Update (nicht 60fps)
