/** Shared visual constants for all entity renderers. */

// ── Player ──
export const PLAYER_BODY_W = 18;
export const PLAYER_BODY_H = 26;
export const PLAYER_HEAD_R = 6;
export const PLAYER_OUTLINE = 1.5;
export const PLAYER_SHADOW_RX = 14;
export const PLAYER_SHADOW_RY = 6;
export const NICKNAME_OFFSET_Y = -28;
export const REVIVE_BAR_OFFSET_Y = -38;
export const REVIVE_BAR_WIDTH = 40;
export const REVIVE_BAR_HEIGHT = 4;
export const DOWNED_ALPHA = 0.4;

/** Weapon visual dimensions per type (length × width). Scaled 1.3x for visibility (#356). */
export const WEAPON_VISUALS: Record<string, { len: number; w: number; color: number }> = {
  knife:            { len: 17, w: 4,   color: 0xb0b0b0 },
  katana:           { len: 31, w: 3,   color: 0xd0d0d0 },
  pistol:           { len: 18, w: 6.5, color: 0x3a3a3a },
  throwing_stars:   { len: 9,  w: 9,   color: 0x707070 },
  shotgun:          { len: 26, w: 8,   color: 0x5c4a1e },
  crossbow:         { len: 29, w: 9,   color: 0x5a3820 },
  mg:               { len: 23, w: 8,   color: 0x4a4e54 },
  sniper:           { len: 34, w: 5,   color: 0x2e2e2e },
  rocket_launcher:  { len: 36, w: 10,  color: 0x3a4a30 },
  banana_peel:      { len: 9,  w: 6.5, color: 0xffd700 },
  mine:             { len: 13, w: 8,   color: 0x404040 },
  firecracker:      { len: 13, w: 5,   color: 0xcc1a00 },
};
export const WEAPON_VISUAL_DEFAULT = { len: 18, w: 6.5, color: 0x3a3a3a };

// ── Projectile ──
interface ProjectileVisual {
  shape: 'circle' | 'rect';
  color: number;
  w: number;
  h: number;
}
export const PROJECTILE_VISUALS: Record<string, ProjectileVisual> = {
  pistol:          { shape: 'circle', color: 0xffffff,  w: 3,  h: 3 },
  throwing_stars:  { shape: 'circle', color: 0xcccccc,  w: 4,  h: 4 },
  shotgun:         { shape: 'circle', color: 0xfbbf24,  w: 2.5, h: 2.5 },
  crossbow:        { shape: 'rect',   color: 0x8b5e3c,  w: 10, h: 2 },
  mg:              { shape: 'rect',   color: 0x60a5fa,  w: 7,  h: 3 },
  sniper:          { shape: 'rect',   color: 0xffffff,  w: 12, h: 3 },
  rocket_launcher: { shape: 'rect',   color: 0xff6600,  w: 8,  h: 4 },
  boss_bolt:       { shape: 'circle', color: 0xcc44ff,  w: 5,  h: 5 },
  corrupted_bolt:  { shape: 'circle', color: 0x9944ff,  w: 4,  h: 4 },
};
export const PROJECTILE_VISUAL_DEFAULT: ProjectileVisual = { shape: 'circle', color: 0xfbbf24, w: 4, h: 4 };

// ── Grenade ──
export const GRENADE_RADIUS = 8;
export const GRENADE_COLOR = 0x4a5c3a;
export const GRENADE_FUSE_COLOR = 0xff6600;
export const GRENADE_GLOW_COLOR = 0xff4400;

// ── Zombie (ultra-dark, grim palette — menacing silhouettes) ──
export const ZOMBIE_COLORS: Record<string, number> = {
  standard: 0x4a0c0c,  // dried blood
  fast: 0x55380a,      // dark rust
  tank: 0x2a0e4a,      // deep violet
  exploding: 0x0a3a1c, // gangrene green
  brute: 0x551414,     // dark blood
  necromancer: 0x220638, // void purple
  corrupted: 0x2a0a3a,  // dark cyber purple
  hivemind: 0x2a0a3a,   // psionic dark purple
  splitter: 0x4a3a0c,   // sickly ochre — bursts into spawnlings
  spawnling: 0x5a4a1c,  // pale ochre (smaller, lighter kin)
  screamer: 0x0c2a4a,   // bruised deep blue
  shielded: 0x33383d,   // gunmetal (bone-plate front)
};
export const ZOMBIE_COLOR_DEFAULT = 0x4a0c0c;
/** Secondary accent colors per zombie type (outlines, details). */
export const ZOMBIE_ACCENTS: Record<string, number> = {
  standard: 0x2a0505,
  fast: 0x3a2206,
  tank: 0x140828,
  exploding: 0x051e0e,
  brute: 0x2a0606,
  necromancer: 0x100420,
  corrupted: 0x150520,
  hivemind: 0x100420,
  splitter: 0x2a2006,
  spawnling: 0x332808,
  screamer: 0x061628,
  shielded: 0x1c2024,
};
/** Glowing eye colors per zombie type. */
export const ZOMBIE_EYE_COLORS: Record<string, number> = {
  standard: 0xff4422,  // burning orange
  fast: 0xffdd00,      // blazing gold
  tank: 0xff0808,      // arterial red
  exploding: 0x44ff44, // radioactive green
  brute: 0xff3300,     // furious red-orange
  necromancer: 0xbb33ff, // void violet
  corrupted: 0xcc44ff,  // pulsing violet
  hivemind: 0xff8844,   // psionic amber
  splitter: 0xd8c832,   // festering yellow
  spawnling: 0xe8dc66,  // bright larval yellow
  screamer: 0x44ccff,   // piercing cyan
  shielded: 0xff6644,   // ember behind the plate
};
/** Bone/exposed tissue color for decay details. */
export const ZOMBIE_BONE_COLOR = 0xb89870;
/** Torn clothing/fabric color. */
export const ZOMBIE_CLOTH_COLOR = 0x2a2822;
export const TANK_HP_BAR_WIDTH = 40;
export const TANK_HP_BAR_HEIGHT = 3;
export const TANK_HP_BAR_OFFSET_Y = 28;

// ── Boss ──
export const BOSS_HP_BAR_WIDTH = 60;
export const BOSS_HP_BAR_HEIGHT = 5;
export const BOSS_HP_BAR_OFFSET_Y = 35;

// ── Deployable Traps ──
export const DEPLOYABLE_COLORS: Record<string, number> = {
  banana: 0xffd700,      // gold yellow
  mine: 0x555555,        // dark grey
  firecracker: 0xff2200, // bright red
};
export const DEPLOYABLE_SIZE = 10; // base radius for drawing

// ── Barricade ──
export const BARRICADE_COLOR_ALIVE = 0x5a6e3a;   // military olive green
export const BARRICADE_COLOR_DESTROYED = 0x4a4a42; // dark rubble grey
export const BARRICADE_SANDBAG_COLOR = 0x8a7e5a;   // sandbag tan
export const BARRICADE_PLANK_COLOR = 0x4a3a22;     // dark wood
export const BARRICADE_METAL_COLOR = 0x3a3a3a;     // metal reinforcement

// ── Door (Tactical Security Door) ──
export const DOOR_COLOR_CLOSED = 0x4a5558;     // brighter steel panel — visible on dark maps
export const DOOR_COLOR_OPEN = 0x1a1e20;        // dark void when open
export const DOOR_FRAME_COLOR = 0x6a7a80;       // lighter steel frame for contrast
export const DOOR_OPEN_FRAME_COLOR = 0x3a4a4c;  // brighter frame when open
export const DOOR_HINGE_COLOR = 0x8a9090;       // metallic bolt/rivet
export const DOOR_HANDLE_COLOR = 0x607070;      // recessed handle
export const DOOR_LED_CLOSED = 0xff2200;        // security LED: locked (red)
export const DOOR_LED_OPEN = 0x22dd44;          // security LED: unlocked (green)
export const DOOR_PANEL_COLOR = 0x2a3030;       // recessed security panel
export const DOOR_HP_BAR_WIDTH = 28;
export const DOOR_HP_BAR_HEIGHT = 3;
export const DOOR_HP_BAR_OFFSET_Y = -2;         // below tile (tile-relative)

// ── Explosive Barrel ──
export const BARREL_COLOR_BODY = 0x6e2a1a;       // dark red-brown
export const BARREL_COLOR_DAMAGED = 0x4a1a0e;    // darker when damaged
export const BARREL_COLOR_RIM = 0x2a2a2a;        // dark metal rim
export const BARREL_COLOR_STRIPE = 0xcc6600;     // orange hazard stripe
export const BARREL_HP_BAR_WIDTH = 28;
export const BARREL_HP_BAR_HEIGHT = 3;
export const BARREL_HP_BAR_OFFSET_Y = -18;

// ── Furniture ──
export const FURNITURE_COLORS: Record<string, { fill: number; accent: number; outline: number }> = {
  crate:           { fill: 0x5e4422, accent: 0x7a5a30, outline: 0x3a2210 },
  shelf:           { fill: 0x6a5232, accent: 0x8a6a42, outline: 0x3a2210 },
  lab_bench:       { fill: 0x606868, accent: 0x808888, outline: 0x404040 },
  equipment:       { fill: 0x4a5a5a, accent: 0x4aaa9a, outline: 0x2a3a3a },
  desk:            { fill: 0x5a4830, accent: 0x7a6240, outline: 0x3a2218 },
  filing_cabinet:  { fill: 0x4a4a50, accent: 0x6a6a70, outline: 0x2a2a30 },
  weapon_rack:     { fill: 0x3a3a40, accent: 0x8a8a90, outline: 0x1a1a20 },
  ammo_crate:      { fill: 0x4a5a2a, accent: 0x6a7a3a, outline: 0x2a3a18 },
  medical_bed:     { fill: 0xc0c0c0, accent: 0x4a9a7a, outline: 0x707070 },
  supply_cabinet:  { fill: 0xb0b0b0, accent: 0xdd3a48, outline: 0x707070 },
  vending_machine: { fill: 0x3a4a6a, accent: 0x4a9aee, outline: 0x2a3a4a },
};
export const FURNITURE_COLOR_DEFAULT = { fill: 0x5e4422, accent: 0x7a5a30, outline: 0x3a2210 };
export const FURNITURE_SHADOW_ALPHA = 0.3;
export const FURNITURE_SHADOW_OFFSET = 2;

// ── Grenade Landing Marker ──
export const LANDING_MARKER_RADIUS = 16;
export const LANDING_MARKER_COLOR = 0xff6600;
export const LANDING_MARKER_ALPHA = 0.4;

// ── Blast Wave ──
export const BLAST_WAVE_COLOR = 0xff6600;
export const BLAST_WAVE_DURATION_MS = 400;
export const BLAST_WAVE_LINE_WIDTH = 3;

// ── Melee Arc VFX ──
export const MELEE_ARC_KNIFE_COLOR = 0xc0c0c0;
export const MELEE_ARC_KATANA_COLOR = 0xe8e0ff;
export const MELEE_ARC_KNIFE_RADIUS = 48;
export const MELEE_ARC_KATANA_RADIUS = 72;
export const MELEE_ARC_KNIFE_ANGLE = Math.PI * 0.6;     // ~108° sweep
export const MELEE_ARC_KATANA_ANGLE = Math.PI * 0.75;   // ~135° sweep
export const MELEE_ARC_KNIFE_DURATION_MS = 140;
export const MELEE_ARC_KATANA_DURATION_MS = 200;
export const MELEE_ARC_LINE_WIDTH_START = 3;
export const MELEE_ARC_LINE_WIDTH_END = 1;

// ── Boss Telegraphs & Hazards ──
/** Red — direct damage zone (shockwave, charge lane). */
export const TELEGRAPH_DANGER = 0xe23b3b;
/** Orange — physical impact (slam). */
export const TELEGRAPH_PHYSICAL = 0xe28a3b;
/** Violet — magic (tentacles, summon ring, teleport implosion). */
export const TELEGRAPH_MAGIC = 0x9b4de2;
/** Poison palette — shared by puddles, boss clouds and teleport warnings (one look). */
export const POISON_COLOR = 0x44ff44;
export const POISON_GLOW_COLOR = 0x00cc22;
export const HAZARD_TENTACLE_COLOR = 0x9b4de2;
export const HAZARD_TENTACLE_CORE = 0x53276e;

// ── Effects ──
export const HITMARKER_SIZE = 10;
export const HITMARKER_WIDTH = 2;
export const DAMAGE_NUMBER_POOL = 20;

// ── Interaction Prompt ──
/** Must match INTERACT_RANGE in door-interaction-system.ts (64px) — prompt only shows when E actually works. */
export const PROMPT_DISTANCE = 64;  // pixels — show [E] when player is within interaction range

/** Lighten a hex color by a fraction (0-1). */
export function lightenColor(color: number, amount: number): number {
  const r = Math.max(0, Math.min(255, ((color >> 16) & 0xff) + 255 * amount)) | 0;
  const g = Math.max(0, Math.min(255, ((color >> 8) & 0xff) + 255 * amount)) | 0;
  const b = Math.max(0, Math.min(255, (color & 0xff) + 255 * amount)) | 0;
  return (r << 16) | (g << 8) | b;
}
