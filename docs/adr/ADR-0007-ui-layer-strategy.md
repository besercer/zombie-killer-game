# ADR-0007: UI Layer Strategy — HTML Overlay

**Status:** Accepted
**Date:** 2026-02-26

## Context

Zombie-Killer hat zwei UI-Bereiche:
1. **Game Rendering:** Spielfeld, Sprites, Effekte → PixiJS Canvas
2. **UI Overlays:** Menus, HUD, Shop, Banners → ???

Feature-Specs (ZK-7) definieren: "Menu als HTML-Overlay (nicht im Canvas) für Accessibility". HUD zeigt HP, Ammo, Wave, Geld. Menus haben Buttons mit Hover/Focus States. Alles muss i18n-fähig sein (de + en).

## Decision

**HTML/CSS + Tailwind CSS** für alle UI-Overlays. PixiJS rendert nur das Spielfeld.

### Layer-Stack

```
┌───────────────────────────────┐  z-index: 50
│  Menus (Main Menu, Pause,     │  Position: fixed
│  Game Over, Shop)             │  Pointer Events: auto
├───────────────────────────────┤  z-index: 40
│  Banners (Wave Start/Complete)│  Position: fixed
│  Pointer Events: none         │  CSS animations
├───────────────────────────────┤  z-index: 30
│  HUD (HP, Ammo, Wave, $)     │  Position: fixed
│  Pointer Events: none         │  Updated per frame
├───────────────────────────────┤  z-index: 0
│  PixiJS Canvas                │  Position: fixed, 100vw×100vh
│  Game Rendering               │  Pointer Events: auto (in-game)
└───────────────────────────────┘
```

### HTML-Struktur

```html
<body>
  <!-- PixiJS Canvas (injected by PixiJS) -->
  <canvas id="game-canvas"></canvas>

  <!-- HUD Overlay -->
  <div id="hud" class="pointer-events-none fixed inset-0 z-30">
    <div id="hud-wave" class="..."><!-- Wave + Zombie Counter --></div>
    <div id="hud-currency" class="..."><!-- Currency --></div>
    <div id="hud-hp" class="..."><!-- HP Bar --></div>
    <div id="hud-ammo" class="..."><!-- Ammo + Weapon --></div>
    <div id="hud-reload" class="..."><!-- Reload Bar --></div>
  </div>

  <!-- Banner Overlay -->
  <div id="banner" class="pointer-events-none fixed inset-0 z-40">
    <!-- Wave Start/Complete banners, CSS fade in/out -->
  </div>

  <!-- Menu Overlay -->
  <div id="menu" class="fixed inset-0 z-50">
    <!-- Main Menu / Pause / Game Over, conditionally shown -->
  </div>
</body>
```

### UI Updates (HUD)

```typescript
// UIBridge: Game State → DOM (differential updates)
class UIBridge {
  private elements: {
    hpBar: HTMLElement;
    hpText: HTMLElement;
    ammoText: HTMLElement;
    waveText: HTMLElement;
    zombieCountText: HTMLElement;
    currencyText: HTMLElement;
    reloadBar: HTMLElement;
  };

  update(state: UIState): void {
    // Nur geänderte Werte → DOM-Attribut/Text updaten
    // HP Bar: CSS transform scaleX (kein Layout Reflow)
    // Reload Bar: CSS transform scaleX + transition
    // Texte: textContent (nicht innerHTML)
  }
}
```

**Performance-Regel:** HUD-Updates nutzen nur `textContent` und CSS `transform` — kein `innerHTML`, kein Layout-Reflow pro Frame.

### Menu-System

```typescript
class MenuManager {
  show(menu: 'main' | 'pause' | 'gameOver'): void;
  hide(): void;
  isVisible(): boolean;
}
```

Menus werden via `display: none` / `display: flex` getoggelt. Kein dynamisches HTML-Erstellen.

### Keyboard Navigation (Accessibility)

- Alle Buttons sind `<button>` Elements (nicht `<div onclick>`)
- Tab-Navigation in Menus
- Enter/Space zum Aktivieren
- ESC schließt Pause-Menu
- `aria-label` auf Icons
- Focus-Trap in modalen Menus (Pause, Game Over)

### i18n Integration

```typescript
// UI-Texte über i18n-Funktion
const t = getTranslation(locale);

hpText.textContent = t('hud.hp');
waveText.textContent = t('wave.banner', { wave: 5 }); // "Welle 5"
```

## Alternatives Considered

- **PixiJS für UI (Canvas-basiert):**
  Pixis eigenes Text/UI-System. Keine native Accessibility (kein Tab, kein Screen Reader), aufwändig für Forms und Scrolling. Nur sinnvoll für In-Game-Effekte (Damage Numbers, Health Bars über Entities).

- **React/Preact für UI:**
  Component-basiert, deklarativ. Aber: zusätzliches Framework (Bundle-Size, Hydration, Virtual DOM Overhead). Für ein HUD mit 6 Feldern und 3 Menus ist vanilla HTML + Tailwind leichtgewichtiger.

- **Lit/Web Components:**
  Shadow DOM, encapsulated Styling. Overhead für einfache UI-Elemente. Keine breite Tailwind-Integration.

## Consequences

- Klare Trennung: PixiJS = Game Rendering, HTML = UI
- Tailwind CSS für konsistentes Styling ohne custom CSS
- Accessibility out-of-the-box (semantisches HTML, Keyboard, Screen Reader)
- i18n einfach (textContent setzen)
- Kein Framework-Overhead für UI — vanilla DOM-Manipulation
- HUD-Performance: nur textContent + transform → 0 Layout-Reflow pro Frame
- Menus blockieren Game Input wenn sichtbar (Pointer Events auf Menu-Layer)
- Canvas-Events (Klick zum Schießen) nur aktiv wenn kein Menu offen
