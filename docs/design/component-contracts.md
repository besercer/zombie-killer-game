# Component Contracts — Zombie-Killer

> Definiert visuelle Specs für alle UI-Komponenten. Frontend Engineer implementiert nach diesen Contracts.

## 1. Button

### Variants

| Variant | Background | Text | Border | Glow | Use |
|---------|-----------|------|--------|------|-----|
| `primary` | accent-primary | text-inverse | none | accent-glow (hover) | Start Game, Play Again |
| `ghost` | transparent | text-secondary | none | none | Resume, Settings |
| `danger` | danger-primary | text-primary | none | danger-glow (hover) | Quit, Destructive |
| `outline` | transparent | accent-primary | border-accent | accent-glow (hover) | Secondary actions |

### Sizes

| Size | Padding | Font | Min Width |
|------|---------|------|-----------|
| `sm` | 6px 12px | text-caption, semibold | 80px |
| `md` | 10px 20px | text-button, semibold | 120px |
| `lg` | 14px 28px | text-body, bold | 160px |

### States

```css
/* Default */
background: var(--btn-primary-bg);
border-radius: var(--radius-md);
transition: transform var(--duration-fast) var(--ease-out),
            box-shadow var(--duration-fast) var(--ease-out),
            background var(--duration-fast) var(--ease-smooth);

/* Hover */
background: var(--btn-primary-bg-hover);
transform: translateY(-1px);
box-shadow: 0 0 16px var(--btn-primary-glow);

/* Active */
transform: translateY(0);
box-shadow: 0 0 8px var(--btn-primary-glow);

/* Focus-Visible */
outline: 2px solid var(--accent-primary);
outline-offset: 2px;

/* Disabled */
opacity: 0.4;
cursor: not-allowed;
pointer-events: none;
```

### A11y
- `<button>` Element (nicht `<div>`)
- Keyboard: Enter/Space zum Aktivieren
- Focus-Visible Ring: `2px solid accent-primary`, `2px offset`
- Disabled: `aria-disabled="true"`, visuell gedimmt

### Do / Don't
- Do: Klare, kurze Labels ("Spiel starten", nicht "Klicke hier um ein neues Spiel zu starten")
- Don't: Mehr als 2 Primary Buttons pro Screen
- Don't: Button ohne Text (nur Icon) ohne `aria-label`

---

## 2. HP Bar

### Aufbau

```
┌─ Container (bg: hp-bg, radius-sm, overflow: hidden) ─────────┐
│ ┌─ Fill (transform: scaleX, origin: left) ──────────┐        │
│ │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│        │
│ └────────────────────────────────────────────────────┘        │
└───────────────────────────────────────────────────────────────┘
 70 / 100   ← Text rechts neben Bar (mono, tabular-nums)
```

### Specs

| Property | Value |
|----------|-------|
| Container Width | 240px |
| Container Height | 12px |
| Container BG | var(--hp-bg) |
| Container Radius | var(--radius-sm) |
| Fill Transition | `transform 250ms var(--ease-smooth)` |
| Text Font | var(--font-mono), var(--text-hud-value) |
| Text Position | 8px rechts neben Container |

### Color Logic

```typescript
function getHpColor(current: number, max: number): string {
  const ratio = current / max;
  if (ratio > 0.6) return 'var(--hp-full)';     // Grün
  if (ratio > 0.3) return 'var(--hp-medium)';    // Amber
  return 'var(--hp-critical)';                    // Rot
}
```

### Pulse bei Critical

```css
.hp-bar-fill--critical {
  animation: hp-critical-pulse 1s ease-in-out infinite;
}
```

Nur aktiv wenn HP < 30%. Respektiert `prefers-reduced-motion`.

---

## 3. Reload Bar

### Aufbau

```
┌─ Container (bg: reload-bg, radius-sm, overflow: hidden) ─┐
│ ┌─ Fill (scaleX: 0→1 über reloadTime) ─────┐             │
│ │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│             │
│ └───────────────────────────────────────────┘             │
└───────────────────────────────────────────────────────────┘
```

### Specs

| Property | Value |
|----------|-------|
| Width | 120px |
| Height | 4px |
| Fill Color | var(--reload-fill) |
| BG Color | var(--reload-bg) |
| Fill Technique | `transform: scaleX()` via JS (per frame), `transform-origin: left` |
| Visibility | `opacity: 0` when not reloading, `opacity: 1` when reloading |
| Transition (show/hide) | `opacity var(--duration-fast) var(--ease-out)` |

---

## 4. Wave Banner

### Aufbau

```
┌─ Banner (centered, position: fixed) ────────────────┐
│                                                      │
│               WELLE 5                                │
│                                                      │
└──────────────────────────────────────────────────────┘
```

### Variants

| Variant | Text | Border | Glow |
|---------|------|--------|------|
| `wave-start` | "WELLE {n}" | border-accent (green) | accent-glow |
| `wave-complete` | "WELLE GESCHAFFT!" | amber border | currency-glow |

### Specs

| Property | Value |
|----------|-------|
| Font | var(--font-display), var(--text-hud-large), extrabold |
| Text Transform | uppercase |
| Letter Spacing | 0.05em |
| Padding | 16px 32px |
| Background | var(--bg-overlay) |
| Border | 1px solid (variant-dependent) |
| Border Radius | var(--radius-lg) |
| Box Shadow | `0 0 20px [glow-color]` |

### Animation Timeline

```
  0ms              300ms                         2300ms   2500ms
   │──── banner-in ──│──────── visible hold ──────│─ out ─│
   │  300ms ease-out │         2000ms              │200ms  │
```

---

## 5. Main Menu

### Layout

```
┌──────────────────────────────────────────────────────────────────┐
│                                                                  │
│                    (canvas visible behind, dimmed)                │
│                                                                  │
│                ┌──────────────────────────┐                      │
│                │                          │                      │
│                │     ZOMBIE-KILLER        │  ← text-title, green │
│                │                          │                      │
│                │   ┌──────────────────┐   │                      │
│                │   │  Spiel starten   │   │  ← btn primary lg   │
│                │   └──────────────────┘   │                      │
│                │                          │                      │
│                │   ┌──────────────────┐   │                      │
│                │   │  Einstellungen   │   │  ← btn ghost lg     │
│                │   └──────────────────┘   │    (disabled MVP)    │
│                │                          │                      │
│                └──────────────────────────┘                      │
│                                                                  │
│                       v0.1.0 — de          ← caption, tertiary   │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

### Specs

| Property | Value |
|----------|-------|
| Overlay BG | var(--bg-overlay-heavy) |
| Backdrop Filter | blur(12px) |
| Panel BG | var(--bg-surface) |
| Panel Border | 1px solid var(--border-default) |
| Panel Radius | var(--radius-xl) |
| Panel Padding | var(--space-12) |
| Panel Max Width | 400px |
| Button Spacing | var(--space-4) |
| Title Font | var(--text-title), extrabold |
| Title Color | var(--accent-primary) |
| Title Letter Spacing | -0.02em |

### Animation
- **Enter:** `fade-in` 400ms ease-out (Panel + Overlay)
- **Exit:** `fade-out` 250ms ease-in

---

## 6. Pause Menu

### Layout

```
┌──────────────────────────────────────────────────────────────────┐
│                                                                  │
│                    (game frozen, canvas dimmed)                   │
│                                                                  │
│                ┌──────────────────────────┐                      │
│                │                          │                      │
│                │        PAUSE             │  ← text-heading      │
│                │                          │                      │
│                │   ┌──────────────────┐   │                      │
│                │   │   Fortsetzen     │   │  ← btn primary md   │
│                │   └──────────────────┘   │                      │
│                │                          │                      │
│                │   ┌──────────────────┐   │                      │
│                │   │   Beenden        │   │  ← btn danger md    │
│                │   └──────────────────┘   │                      │
│                │                          │                      │
│                └──────────────────────────┘                      │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

Gleiche Panel-Specs wie Main Menu, aber:
- Kein Title-Glow (subtiler)
- Kleinere Buttons (md statt lg)
- "Beenden" als `danger` variant

---

## 7. Game Over Screen

### Layout

```
┌──────────────────────────────────────────────────────────────────┐
│                                                                  │
│                ┌──────────────────────────┐                      │
│                │                          │                      │
│                │       GAME OVER          │  ← text-title, red   │
│                │                          │                      │
│                │  ┌────────────────────┐  │                      │
│                │  │ Welle          5   │  │  ← Stats-Reihen     │
│                │  │ Kills         47   │  │    label: tertiary   │
│                │  │ Genauigkeit  72%   │  │    value: primary    │
│                │  │ Schaden    4.350   │  │    mono, tabular     │
│                │  └────────────────────┘  │                      │
│                │                          │                      │
│                │   ┌──────────────────┐   │                      │
│                │   │  Nochmal spielen │   │  ← btn primary lg   │
│                │   └──────────────────┘   │                      │
│                │                          │                      │
│                │   ┌──────────────────┐   │                      │
│                │   │   Hauptmenü      │   │  ← btn ghost lg     │
│                │   └──────────────────┘   │                      │
│                │                          │                      │
│                └──────────────────────────┘                      │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

### Stats-Tabelle Specs

| Property | Value |
|----------|-------|
| Layout | 2-column grid: label (left-aligned) + value (right-aligned) |
| Label Font | var(--text-hud), var(--text-tertiary) |
| Value Font | var(--font-mono), var(--text-hud-value), var(--text-primary), tabular-nums |
| Row Spacing | var(--space-3) |
| Border Bottom | 1px solid var(--border-subtle) (zwischen Reihen) |
| Container BG | var(--bg-elevated) |
| Container Padding | var(--space-4) |
| Container Radius | var(--radius-md) |

### Title
- "GAME OVER": `text-title`, `extrabold`, `danger-text`
- Glow: `text-shadow: 0 0 20px var(--danger-glow)`

### Animation
- **Enter:** Staggered fade-in — Title (0ms) → Stats (100ms) → Buttons (200ms)
- Duration: 400ms per element, ease-out

---

## 8. Currency Display (HUD)

### Aufbau

```
┌──────────────┐
│  $  450      │
└──────────────┘
```

### Specs

| Property | Value |
|----------|-------|
| $ Symbol | var(--text-hud), var(--currency-primary) |
| Number | var(--font-mono), var(--text-hud-value), var(--currency-bright), tabular-nums |
| Gap | var(--space-1) |
| Container | same as other HUD elements |

### Animation bei Earn
1. Zahl springt: `currency-pop` (200ms, ease-spring)
2. Kurzer Glow: `box-shadow: 0 0 12px var(--currency-glow)` → fade out

---

## 9. Wave Info Display (HUD)

### Aufbau

```
┌────────────────────────┐
│  WELLE 5               │  ← Label uppercase + number
│  Verbleibend: 15 / 30  │  ← Counter
└────────────────────────┘
```

### Specs

| Property | Value |
|----------|-------|
| "WELLE" Label | var(--text-hud), uppercase, letter-spacing: 0.05em, var(--text-tertiary) |
| Wave Number | var(--font-mono), var(--text-hud-value), var(--text-primary) |
| "Verbleibend" | var(--text-caption), var(--text-tertiary) |
| Counter | var(--font-mono), var(--text-hud), var(--text-secondary) |
| Line Spacing | var(--space-1) |

### States
- ACTIVE: zeigt Counter normaler Text
- COMPLETE: "Welle geschafft!" in green-400
- PREP: "Nächste Welle: 15s" mit Countdown

---

## Shared HUD Container Specs

Alle HUD-Gruppen (Wave, Currency, HP, Weapon) teilen:

| Property | Value |
|----------|-------|
| Background | var(--hud-bg) |
| Border | 1px solid var(--hud-border) |
| Border Radius | var(--radius-md) |
| Padding | var(--space-2) var(--space-3) |
| Pointer Events | none |
| Position | fixed |
