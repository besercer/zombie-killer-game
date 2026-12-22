# Character Classes — Zombie-Killer Guide

> **Classification:** How-to Guide
> **Audience:** Players — new and experienced
> **Freshness trigger:** Update when characters.json passives change, or new classes are added

## Overview

Before each game you choose a **character class**. Each class has a fixed set of passive bonuses that shape your playstyle throughout the entire run. You cannot change your class mid-game.

In multiplayer, each player chooses independently — there is no class lock, and combining complementary classes is a valid team strategy.

---

## The Five Classes

### Soldat (Soldier)

> *"Ausgebildeter Infanterist mit Fokus auf Präzision und Kampfbereitschaft."*

**Start weapon:** Pistol
**Start grenades:** 2

| Passive | Value |
|---------|-------|
| Reload speed | +15% |
| Accuracy bonus | +10% |

**Who this is for:** Players who want a safe, well-rounded start. The reload bonus is especially strong with MG and Sniper. Good in all difficulty levels.

**Multiplayer role:** Flexible DPS. Works in any team composition.

---

### Sanitäter (Medic)

> *"Feldmediziner der auch unter Feuer kühlen Kopf bewahrt."*

**Start weapon:** Pistol
**Start grenades:** 2

| Passive | Value |
|---------|-------|
| Medkit effectiveness | +50% |
| HP regen | 0.2 HP/sec |

**Who this is for:** Players who like survivability over aggression. The HP regen is subtle early but keeps you topped up between waves. Essential in Hard/Extreme.

**Multiplayer role:** Self-sustain support. In MP, buy a medkit and share it with downed teammates.

---

### Aufklärer (Scout)

> *"Schnell, leise, immer einen Schritt voraus."*

**Start weapon:** Knife
**Start grenades:** 2

| Passive | Value |
|---------|-------|
| Movement speed | +20% |
| Visibility radius | +30% |

**Who this is for:** Experienced players. Starting with the knife means you need to buy a ranged weapon immediately. The payoff: you outrun everything and spot threats early.

**Multiplayer tip:** Scout the map and report where zombies are coming from. Your visibility radius makes you the team's early warning system.

---

### Ingenieur (Engineer)

> *"Meister der Befestigung. Seine Barrikaden halten mehr aus, seine Reparaturen gehen schneller."*

**Start weapon:** Pistol
**Start grenades:** 2

| Passive | Value |
|---------|-------|
| Barricade HP | +50% |
| Repair speed | +30% |

**Who this is for:** Players who like controlling the map. Stronger barricades create chokepoints that slow zombie advances significantly — especially on Hard+.

**Multiplayer role:** Base builder. Keep barricades repaired while teammates push forward. Buy the Barricade Repair supply in the shop.

---

### Sprengstoff (Demolitions)

> *"Wenn alles brennen soll."*

**Start weapon:** Pistol
**Start grenades:** 4

| Passive | Value |
|---------|-------|
| Explosion radius | +25% |
| Start grenades | 4 (instead of 2) |

**Who this is for:** Players who love area denial. Four starting grenades let you handle the first several waves before the shop even opens. Pairs extremely well with the Rocket Launcher.

**Multiplayer role:** Crowd control. Drop grenades on zombie clusters to keep teammates from getting surrounded.

---

## Class Combos (Multiplayer)

| Team Size | Recommended Combo |
|-----------|------------------|
| 2 players | Soldier + Medic |
| 3 players | Soldier + Medic + Engineer |
| 4 players | Soldier + Medic + Engineer + Demolitions |

**Scout** is a wildcard — experienced players who choose Scout bring map awareness that partially replaces dedicated scouting in the early game.

---

## Passive Values at a Glance

| Class | Speed | Reload | Accuracy | Medkit | HP Regen | Vision | Barricade HP | Repair | Explosion | Grenades |
|-------|-------|--------|----------|--------|----------|--------|--------------|--------|-----------|----------|
| Soldier | — | +15% | +10% | — | — | — | — | — | — | 2 |
| Medic | — | — | — | +50% | 0.2/s | — | — | — | — | 2 |
| Scout | +20% | — | — | — | — | +30% | — | — | — | 2 |
| Engineer | — | — | — | — | — | — | +50% | +30% | — | 2 |
| Demolitions | — | — | — | — | — | — | — | — | +25% | 4 |

---

## Tips by Difficulty

| Difficulty | Best Class | Reason |
|------------|-----------|--------|
| Easy | Any | All classes are viable |
| Normal | Soldier | Safe and consistent |
| Hard | Medic | HP regen buys crucial seconds |
| Extreme | Engineer | Barricades become essential for survival |

---

## Freshness

Update this document when:
- `src/shared/config/characters.json` passive values change
- New classes are added
- Class balance is adjusted
