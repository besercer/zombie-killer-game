# Design DNA — Zombie-Killer

> Foundation für alle visuellen Entscheidungen. Wird vor jeder Design-Arbeit gelesen.

## Brand Personality

**3 Adjektive:** Gritty, Energetic, Tactical

- **Gritty:** Dunkle, postapokalyptische Atmosphäre. Nichts ist sauber oder glänzend. Abgenutzte Oberflächen, industrielle Ästhetik.
- **Energetic:** Action-Spiel — hohe Kontraste, leuchtende Akzente, responsive Feedback-Animationen. Das UI fühlt sich lebendig an.
- **Tactical:** Klare Informationshierarchie. HUD liefert kritische Daten auf einen Blick. Kein visuelles Rauschen.

## Target Audience

Casual-bis-Core Gamer im Browser, 16–35 Jahre. Spielen in kurzen Sessions (15–30min). Erwarten sofortige Lesbarkeit der Game-UI. Kennen Genre-Konventionen (HP-Balken, Ammo-Counter, Wave-Anzeige).

## Design Decisions

| Aspekt | Entscheidung | Begründung |
|--------|-------------|------------|
| **Theme** | Dark only (kein Light Mode) | Zombie-Spiel = dunkle Atmosphäre, Fokus auf leuchtende Akzente |
| **Density** | Compact (HUD), Comfortable (Menus) | HUD: maximale Info auf minimalem Raum. Menus: große Touch/Click-Targets |
| **Radius** | Sharp (2–4px) | Industriell, taktisch. Keine weichen Rundungen (passt nicht zum Genre) |
| **Shadow** | Subtle + Glow | Minimale Schatten, stattdessen Glow-Effekte auf Akzentfarben (Neon-on-Dark) |
| **Motion** | Purposeful | Schnelle, snappy Transitions für Game-Feedback. Keine dekorativen Animationen |
| **Color Strategy** | Dark Neutral + 2 Akzente (Toxic Green + Blood Red) | Grün = Zombie-Ästhetik, Rot = Gefahr/Damage. Universell verständlich |
| **Iconography** | Outlined, 2px stroke | Scharf, technisch, passt zur taktischen Ästhetik |
| **Typography** | Inter Variable (Body) + Monospace für Zahlen | Inter: exzellente Lesbarkeit. Mono-Zahlen: konsistente Breite im HUD |

## Color Palette

### Primitives (OKLCH)

```
Hintergrund/Neutral (Hue 240 — Blau-Grau, nicht reines Grau)
──────────────────────────────────────────────────────────
neutral-950:  oklch(0.13  0.015 240)   ← Darkest BG
neutral-900:  oklch(0.17  0.015 240)   ← Surface
neutral-850:  oklch(0.21  0.012 240)   ← Elevated Surface
neutral-800:  oklch(0.27  0.010 240)   ← Borders, dividers
neutral-700:  oklch(0.35  0.008 240)   ← Subtle borders
neutral-600:  oklch(0.45  0.006 240)   ← Disabled text
neutral-500:  oklch(0.55  0.005 240)   ← Placeholder text
neutral-400:  oklch(0.65  0.005 240)   ← Secondary text
neutral-300:  oklch(0.75  0.005 240)   ← Tertiary text
neutral-200:  oklch(0.85  0.004 240)   ← Primary text (muted)
neutral-100:  oklch(0.92  0.003 240)   ← Primary text
neutral-50:   oklch(0.97  0.002 240)   ← Bright text, headings

Toxic Green (Hue 145 — Zombie-Akzent)
──────────────────────────────────────
green-950:    oklch(0.18  0.040 145)
green-900:    oklch(0.25  0.060 145)
green-800:    oklch(0.35  0.080 145)
green-700:    oklch(0.45  0.110 145)
green-600:    oklch(0.55  0.140 145)
green-500:    oklch(0.65  0.170 145)   ← Primary accent
green-400:    oklch(0.75  0.180 145)   ← Bright accent
green-300:    oklch(0.82  0.150 145)
green-200:    oklch(0.88  0.100 145)
green-100:    oklch(0.94  0.050 145)

Blood Red (Hue 25 — Damage/Danger)
──────────────────────────────────
red-950:      oklch(0.18  0.050 25)
red-900:      oklch(0.25  0.080 25)
red-800:      oklch(0.35  0.120 25)
red-700:      oklch(0.45  0.160 25)
red-600:      oklch(0.55  0.190 25)
red-500:      oklch(0.60  0.200 25)    ← Danger primary
red-400:      oklch(0.68  0.180 25)    ← Bright danger
red-300:      oklch(0.75  0.140 25)
red-200:      oklch(0.85  0.090 25)
red-100:      oklch(0.92  0.040 25)

Amber/Gold (Hue 85 — Currency, Warnings)
─────────────────────────────────────────
amber-900:    oklch(0.30  0.080 85)
amber-700:    oklch(0.50  0.140 85)
amber-500:    oklch(0.70  0.170 85)    ← Currency color
amber-400:    oklch(0.78  0.160 85)    ← Bright currency
amber-300:    oklch(0.85  0.120 85)

Cold Blue (Hue 240 — Info, Shields, Cooldowns)
───────────────────────────────────────────────
blue-900:     oklch(0.25  0.080 240)
blue-700:     oklch(0.45  0.140 240)
blue-500:     oklch(0.60  0.180 240)   ← Info color
blue-400:     oklch(0.70  0.170 240)
blue-300:     oklch(0.80  0.120 240)
```

### Semantic Tokens

```
Background
──────────
bg-primary:        neutral-950      ← Page/Canvas background
bg-surface:        neutral-900      ← Cards, panels
bg-elevated:       neutral-850      ← Elevated panels, dropdowns
bg-overlay:        neutral-950/80   ← Semi-transparent overlays (menus over canvas)

Text
────
text-primary:      neutral-50       ← Headlines, important text
text-secondary:    neutral-200      ← Body text
text-tertiary:     neutral-400      ← Labels, hints
text-disabled:     neutral-600      ← Disabled state
text-inverse:      neutral-950      ← Text on bright backgrounds

Accent
──────
accent-primary:    green-500        ← Primary actions, zombie theme
accent-primary-hover: green-400     ← Hover state
accent-glow:       green-500/30     ← Glow effect around accent elements

Danger
──────
danger-primary:    red-500          ← Damage, HP critical, errors
danger-glow:       red-500/30       ← Damage glow
danger-text:       red-400          ← Danger text on dark bg

Warning
───────
warning-primary:   amber-500        ← Low ammo, low HP warning zone
warning-text:      amber-400        ← Warning text

Currency
────────
currency-primary:  amber-500        ← Currency icon/number
currency-glow:     amber-500/20     ← Currency glow

Info
────
info-primary:      blue-500         ← Cooldowns, reload bar, info
info-text:         blue-400         ← Info text

Border
──────
border-default:    neutral-800      ← Standard borders
border-subtle:     neutral-700      ← Subtle dividers
border-accent:     green-500/50     ← Accent borders

HP Bar Gradient
───────────────
hp-full:           green-500        ← HP > 60%
hp-medium:         amber-500        ← HP 30–60%
hp-critical:       red-500          ← HP < 30%
```

## Typography

### Font Stack

```
--font-body:    'Inter Variable', 'Inter', system-ui, -apple-system, sans-serif
--font-display: 'Inter Variable', 'Inter', system-ui, sans-serif
--font-mono:    'JetBrains Mono Variable', 'JetBrains Mono', 'Fira Code', monospace
```

**Inter Variable:** Beste Lesbarkeit, variable font (1 Request), tabular numbers feature.
**JetBrains Mono:** Für HUD-Zahlen (Ammo, Wave, Currency) — konsistente Zeichenbreite.

### Type Scale (Game-optimiert)

| Token | Size | Weight | Use |
|-------|------|--------|-----|
| `text-title` | clamp(2rem, 3vw + 1rem, 3rem) | 800 | Game Over Title, Main Menu Title |
| `text-heading` | clamp(1.25rem, 1.5vw + 0.5rem, 1.75rem) | 700 | Wave Banner, Section Headings |
| `text-body` | clamp(0.875rem, 0.5vw + 0.5rem, 1rem) | 400 | Menu text, descriptions |
| `text-hud` | 0.875rem | 600 | HUD labels (Wave, Remaining) |
| `text-hud-value` | 1.125rem | 700 | HUD values (numbers) — Mono font |
| `text-hud-large` | 1.5rem | 800 | Wave number in banner |
| `text-caption` | 0.75rem | 500 | Stats labels, secondary info |
| `text-button` | 0.875rem | 600 | Button labels |

### Rules
- HUD-Zahlen: `font-variant-numeric: tabular-nums` (konsistente Breite)
- Headings: `letter-spacing: -0.02em`, `text-wrap: balance`
- Max line length: `max-width: 45ch` (Menus sind schmaler als Webseiten)
- Kein Uppercase außer für "WAVE" und "GAME OVER" Labels

## Spacing

Game-UI braucht kompaktere Spacing als Web-Apps.

| Token | Value | Use |
|-------|-------|-----|
| `space-1` | 0.25rem (4px) | Minimal gap (icon-to-text) |
| `space-2` | 0.5rem (8px) | HUD element internal padding |
| `space-3` | 0.75rem (12px) | HUD group spacing |
| `space-4` | 1rem (16px) | Menu item padding, standard gap |
| `space-6` | 1.5rem (24px) | Section spacing in menus |
| `space-8` | 2rem (32px) | Large section spacing |
| `space-12` | 3rem (48px) | Menu panel padding |
| `space-16` | 4rem (64px) | Between major sections |

**Kein fluid spacing** (`clamp()`) für HUD — feste Werte, weil das Canvas immer fullscreen ist (kein Viewport-Wechsel wie bei Webseiten). Menus nutzen ebenfalls feste Werte bei 1024px+ Viewport.

## Animation Tokens

| Token | Duration | Easing | Use |
|-------|----------|--------|-----|
| `duration-flash` | 100ms | ease-out | Damage flash, hit feedback |
| `duration-fast` | 150ms | ease-out | Button hover, tooltip show |
| `duration-normal` | 250ms | ease-out | Menu transitions, fade in/out |
| `duration-slow` | 400ms | ease-in-out | Wave banner, game over screen |
| `duration-banner` | 2000ms | — | Wave banner visible time |
| `ease-out` | cubic-bezier(0.16, 1, 0.3, 1) | — | Default exit easing |
| `ease-spring` | cubic-bezier(0.34, 1.56, 0.64, 1) | — | Bouncy elements (currency +) |
| `ease-smooth` | cubic-bezier(0.4, 0, 0.2, 1) | — | Smooth transitions |

### Game-spezifische Animationen

```css
/* Damage Flash — roter Overlay blinkt auf */
@keyframes damage-flash {
  0%   { opacity: 0.4; }
  100% { opacity: 0; }
}
/* Duration: 200ms, ease-out */

/* Wave Banner — Slide in, hold, fade out */
@keyframes wave-banner-in {
  0%   { transform: translateY(-20px) scale(0.95); opacity: 0; }
  100% { transform: translateY(0) scale(1); opacity: 1; }
}
@keyframes wave-banner-out {
  0%   { transform: translateY(0); opacity: 1; }
  100% { transform: translateY(-10px); opacity: 0; }
}
/* In: 300ms ease-out, Hold: 2s, Out: 200ms ease-in */

/* Currency Earn — Zahl springt kurz */
@keyframes currency-pop {
  0%   { transform: scale(1); }
  50%  { transform: scale(1.2); }
  100% { transform: scale(1); }
}
/* Duration: 200ms, ease-spring */

/* HP Bar — Smooth transition */
/* Uses CSS transition on transform: scaleX(), duration: 250ms */
```

## Elevation & Glow

Statt klassischer Schatten nutzt Zombie-Killer **Glow-Effekte** auf dunklem Hintergrund.

| Level | Use | Effect |
|-------|-----|--------|
| 0 | Default HUD | Kein Effekt |
| 1 | Panels, Cards | `border: 1px solid neutral-800` + subtle bg lighten |
| 2 | Menus, Overlays | `border: 1px solid neutral-700` + `backdrop-filter: blur(8px)` + bg-overlay |
| 3 | Active/Focus | `box-shadow: 0 0 12px accent-glow` (grüner Glow) |
| 4 | Critical alerts | `box-shadow: 0 0 20px danger-glow` (roter Glow) |

## Icon System

**Lucide Icons** — outlined, 2px stroke.
- 16px: inline with text
- 20px: in buttons
- 24px: in HUD elements

Für Game-spezifische Icons (Waffen, Granaten): Placeholder SVGs, später Asset-Prompts.
