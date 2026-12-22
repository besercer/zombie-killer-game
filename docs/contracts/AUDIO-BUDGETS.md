# Audio Budgets — Zombie-Killer

**Created:** Sprint 65 (2026-03-12)
**Freshness Trigger:** New audio category, new sound effect, or voice limit change

## Architecture

All audio in Zombie-Killer is **procedurally generated** via Web Audio API (OscillatorNode + filtered white noise). There are **zero external audio files** — no `.ogg`, `.mp3`, or `.wav` assets.

- **Single AudioContext** — created on first user gesture, suspended on tab-hide, resumed on tab-show
- **GainNode chain:** Source → SFX/Music Bus → Master → Destination
- **Volume controls:** Master, SFX, Music (3 sliders, localStorage persistence)
- **Cooldown dedup:** Per-sound `cooldownMs` prevents voice stacking

## Sound Categories

| Category | Count | Cooldown Range | Vary | Voice Limit |
|----------|-------|---------------|------|-------------|
| **Weapons** (fire_*) | 12 | 50–150ms | Yes | ~8 concurrent |
| **Impacts** (hit_*, ricochet) | 6 | 30–80ms | Yes | ~6 concurrent |
| **UI** (ui_click, purchase, etc.) | 5 | 100–200ms | No | 2 concurrent |
| **Zombie** (zombie_*, melee_*) | 8 | 80–200ms | Yes | ~6 concurrent |
| **Boss** (boss_*) | 5 | 200–500ms | No | 2 concurrent |
| **Events** (wave_*, player_*, triumph_*) | 12 | 500–2000ms | No | 1 concurrent |
| **Ambient** (ambient_*, footstep_*, sonar_*) | 10 | 100–500ms | Yes | ~4 concurrent |
| **Music** (ambient_prep, ambient_wave, heartbeat) | 3 | Loop | No | 2 concurrent |
| **Atmosphere** (room_drip, room_hum, room_wind) | 5 | 1000–12000ms | Yes | 3 concurrent |
| **Misc** (door_*, barricade_*) | 7 | 100–300ms | Yes | 3 concurrent |
| **Total** | **73** | — | — | **≤32 Desktop / ≤16 Mobile** |

## Budget Limits

| Metric | Budget | Rationale |
|--------|--------|-----------|
| Max concurrent voices (Desktop) | 32 | Browser AudioContext limit headroom |
| Max concurrent voices (Mobile) | 16 | Safari/iOS constraint |
| Max sound duration | 2.0s | Longest single-shot (boss_death) |
| Music loop duration | ≥30s perceived | Anti-pattern threshold |
| Cooldown minimum | 30ms | Prevents machine-gun stacking |
| Master latency target | <20ms | Web Audio API native scheduling |

## Anti-Fatigue

- Sounds triggered >10×/min have `vary: true` (±50 cent pitch, ±3dB volume)
- Room ambient sounds use ±30% timing variation
- Music loops use filtered noise (no recognizable melodic pattern to fatigue on)

## Format & Asset Pipeline

| Aspect | Value |
|--------|-------|
| Source format | N/A (procedural) |
| Export format | N/A (procedural) |
| Total audio file size | **0 bytes** |
| Runtime memory | AudioContext + active OscillatorNodes only |
| Decoding overhead | None (no decode step) |

## Accessibility

- No information conveyed audio-only — all sounds have visual equivalents
- Mute button: instant silence, single click
- Volume sliders per category (Master/SFX/Music)
- `prefers-reduced-motion`: no specific audio reduction (audio is non-visual)
- AudioContext only created after user gesture (browser autoplay policy)
