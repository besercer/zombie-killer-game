# ADR-0012: Radar/Sonar System (Replaces Minimap)

**Status:** Accepted
**Date:** 2026-03-08
**Deciders:** Game Engineering, Design

---

## Context

The original minimap plan was deprioritized because a standard minimap (static overhead view, always-on) reduces tension and makes zombie positions too obvious. The game's core tension relies on limited information — the fog-of-war light cone is central to this. A minimap contradicts that design pillar.

A **radar/sonar** system preserves tension while providing tactical awareness: it shows nearby entities as pings that fade over time, not a live view.

---

## Decision

### Concept: Sonar Sweep
- Circular display (80px radius) in corner of HUD
- Sweep line rotates continuously (1 revolution per 2s)
- Entities within radar range (400px) are "pinged" as colored dots when the sweep passes over them
- Ping dots fade over 1.5s after discovery (they don't persist — player must keep sweeping)
- Color coding: red = zombie, yellow = item, green = ally player

### Update Strategy: Sweep-Gated (not per-frame)
- Each frame: check if sweep line angle crossed an entity's bearing
- Only entities within `RADAR_RANGE` (400px world units) are pinged
- Entity position at time of ping is rendered — stale data by design
- Preserves uncertainty: zombie moved since last ping → player acts on old info

### Data Flow
```
PlayerTransform → RadarSystem → RadarPing[] → RadarRenderer
```
- `RadarSystem` (client-only, priority 70): queries all entity transforms within range
- Converts world position → radar-relative polar coordinates
- Emits ping when sweep angle crosses entity bearing
- `RadarPing[]`: `{ bearing, distance, type, age }` — max 50 pings retained

### Technical Implementation
- Canvas 2D rendered into PixiJS texture (avoid PixiJS Graphics API for circular sweep)
- `texture.source.update()` each frame (same pattern as fog-of-war)
- HUD overlay: positioned bottom-right, 160×160px canvas
- Dark semi-transparent background with scanline texture

---

## Consequences

**Positive:**
- Preserves tension — pings are stale, player can't perfectly predict zombie positions
- Game-feel: sonar audio ping (short synth pulse) on entity discovery
- Differentiates this HUD from standard games — memorable tactical aesthetic
- Multiplayer: each player's radar is independent (no shared information)

**Negative:**
- Slightly harder to read than minimap for new players — offset by tutorial explanation
- Canvas texture update every frame costs ~0.2ms — acceptable within 16.7ms budget

---

## Why Not Minimap

A minimap with always-visible zombie positions:
1. Removes the need to pay attention to sounds/visuals — undercuts audio and VFX work
2. Makes fog-of-war irrelevant (you can see around the cone via map)
3. Reduces coordination value in multiplayer (no need to call out positions)

The radar preserves all tension while giving just enough information to make tactical decisions.
