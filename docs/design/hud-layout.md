# HUD Layout — Zombie-Killer

> Definiert Positionen und Dimensionen aller HUD-Elemente. HTML-Overlay über dem PixiJS Canvas.

## Gesamtlayout (1920×1080 Referenz)

```
┌──────────────────────────────────────────────────────────────────┐
│                          GAME CANVAS                             │
│                                                                  │
│  ┌─────────────────────┐                     ┌───────────────┐  │
│  │  WELLE 5            │                     │  $ 450         │  │
│  │  Verbleibend: 15/30 │                     └───────────────┘  │
│  └─────────────────────┘                     top-right          │
│  top-left                                                        │
│                                                                  │
│                                                                  │
│                     ┌───────────────────┐                        │
│                     │    WELLE 5        │   ← Wave Banner       │
│                     │  (center, fades)  │     (nur bei Wave-    │
│                     └───────────────────┘      Start/Complete)  │
│                                                                  │
│                                                                  │
│                                                                  │
│                                                                  │
│  ┌──────────────────────────┐        ┌─────────────────────────┐│
│  │ ██████████░░░░  70/100   │        │  [Pistol Icon] PISTOL   ││
│  │ HP Bar                   │        │  12 / 12                ││
│  └──────────────────────────┘        │  ████████████ Reload    ││
│  bottom-left                         └─────────────────────────┘│
│                                      bottom-right                │
└──────────────────────────────────────────────────────────────────┘
```

## HUD-Elemente im Detail

### 1. Wave Info (top-left)

```
┌────────────────────────┐
│  WELLE 5               │   ← text-hud, text-tertiary, uppercase
│  Verbleibend: 15 / 30  │   ← text-hud-value (mono), text-secondary
└────────────────────────┘

Position: top: 16px, left: 16px
Padding: 8px 12px
Background: var(--hud-bg)
Border: 1px solid var(--hud-border)
Border-Radius: var(--radius-md)
```

**States:**
- Wave ACTIVE: zeigt Counter "15 / 30"
- Wave COMPLETE: zeigt "Welle geschafft!" (text green-400)
- Wave PREP: zeigt "Nächste Welle in: 15s" (countdown)

### 2. Currency (top-right)

```
┌──────────────┐
│  $ 450       │   ← text-hud-value (mono), currency-primary
└──────────────┘

Position: top: 16px, right: 16px
Padding: 8px 12px
Background: var(--hud-bg)
Border: 1px solid var(--hud-border)
```

**Animation:** Bei Currency-Gain: `currency-pop` (200ms) auf die Zahl.

### 3. HP Bar (bottom-left)

```
┌─────────────────────────────────────┐
│  ██████████████████░░░░░  70 / 100  │
└─────────────────────────────────────┘

Aufbau:
┌─────────────────────────────────────────┐
│  ┌────────────────────────┐             │
│  │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│░░░░░░░░░░  │  70 / 100
│  └────────────────────────┘             │
└─────────────────────────────────────────┘
     Fill (scaleX)            Empty        Text (mono)

Position: bottom: 16px, left: 16px
Bar Width: 240px
Bar Height: 12px
```

**Farb-Transitions:**
- HP > 60%: `var(--hp-full)` (grün)
- HP 30–60%: `var(--hp-medium)` (amber)
- HP < 30%: `var(--hp-critical)` (rot) + `hp-critical-pulse` Animation

**Technik:**
- Bar Fill: `transform: scaleX(0.7)` mit `transform-origin: left`
- Transition: `transition: transform 250ms var(--ease-smooth)`
- Kein Layout-Reflow (nur transform)

### 4. Weapon & Ammo (bottom-right)

```
┌───────────────────────────┐
│  [Icon]  PISTOL           │   ← Weapon name, text-secondary
│          12 / 12          │   ← Ammo (mono), text-primary
│  ████████████████████████ │   ← Reload bar (nur während Reload)
└───────────────────────────┘

Position: bottom: 16px, right: 16px
Padding: 8px 12px
Background: var(--hud-bg)
Border: 1px solid var(--hud-border)
```

**Weapon Name:** Uppercase, `text-hud`, `text-tertiary`.
**Ammo:** `text-hud-value`, `font-mono`, `text-primary`. Bei 0: `danger-text`.
**Reload Bar:** Unter Ammo-Anzeige, nur sichtbar während Reload.

```
Reload Bar (während Reload):
┌────────────────────────┐
│▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░│   ← scaleX() von 0 → 1 über reloadTime
└────────────────────────┘
Width: 120px, Height: 4px
Fill: var(--reload-fill)
Background: var(--reload-bg)
```

### 5. Wave Banner (center, temporary)

```
              ┌──────────────────────┐
              │                      │
              │      WELLE 5         │   ← text-hud-large, extrabold
              │                      │
              └──────────────────────┘

Position: top: 30%, left: 50%, transform: translate(-50%, -50%)
Padding: 16px 32px
Background: var(--bg-overlay)
Border: 1px solid var(--border-accent)
Box-Shadow: 0 0 20px var(--accent-glow)
```

**Animation:**
1. **Appear:** `wave-banner-in` (300ms, ease-out)
2. **Hold:** 2000ms visible
3. **Disappear:** `wave-banner-out` (200ms, ease-in)
4. `pointer-events: none` (kein Input-Block)

**Varianten:**
- Wave Start: "WELLE {n}" — accent border, green glow
- Wave Complete: "WELLE GESCHAFFT!" — amber border, gold glow

### 6. Damage Flash Overlay (full screen)

```
┌──────────────────────────────────────────────────────────────────┐
│                                                                  │
│                    (red overlay, opacity 0→0.4→0)                │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘

Position: fixed, inset: 0
Background: var(--danger-primary)
Animation: damage-flash 200ms ease-out
pointer-events: none
z-index: 25 (über Canvas, unter HUD)
```

Wird bei jedem Spieler-Damage kurz eingeblendet. Nur visuelles Feedback.

## Responsive Verhalten

Das Spiel ist für Desktop optimiert (1024px+). Kein Mobile-Support im MVP.

| Viewport | Verhalten |
|----------|-----------|
| < 1024px | Warnung: "Bildschirm zu klein" (kein Gameplay) |
| 1024–1280px | HUD-Elemente etwas kleiner, weniger Padding |
| 1280–1920px | Standard-Layout (wie oben) |
| > 1920px | HUD-Positionen bleiben an Rändern, Canvas füllt Viewport |

## z-Index Stack

| Layer | z-index | Content |
|-------|---------|---------|
| Canvas | 0 | PixiJS Game Rendering |
| Damage Flash | 25 | Roter Overlay bei Treffer |
| HUD | 30 | HP, Ammo, Wave, Currency |
| Banner | 40 | Wave Start/Complete |
| Menu | 50 | Main Menu, Pause, Game Over |

## Performance-Regeln

1. **Kein DOM-Reflow im Game Loop** — nur `textContent` und `transform`
2. **HP Bar:** `transform: scaleX()` mit transition — keine width-Änderung
3. **Reload Bar:** `transform: scaleX()` — rein CSS-gesteuert
4. **Banner:** CSS-Animationen (keyframes), kein JavaScript-Timing im Loop
5. **HUD Update Budget:** < 0.5ms pro Frame (laut PERF-BUDGETS.md)
