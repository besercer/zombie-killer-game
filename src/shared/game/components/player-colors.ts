/**
 * Player color palette (10 colors).
 * Values are PixiJS-compatible hex numbers (0xRRGGBB).
 * Players choose their color in lobby (MP) or settings (solo).
 */
export const PLAYER_COLORS: readonly number[] = [
  0x3a8a3a, // olive green
  0x3a6ecc, // steel blue
  0xcc8822, // desert tan
  0x8a3a8a, // muted purple
  0xb83838, // crimson
  0x3a9090, // teal
  0xb8a030, // khaki gold
  0xb85570, // dusty rose
  0x6a8a3a, // camo green
  0x6666b8, // slate blue
] as const;

/** CSS hex strings for the same palette (used in HTML/CSS contexts). */
export const PLAYER_COLORS_CSS: readonly string[] = [
  '#3a8a3a',
  '#3a6ecc',
  '#cc8822',
  '#8a3a8a',
  '#b83838',
  '#3a9090',
  '#b8a030',
  '#b85570',
  '#6a8a3a',
  '#6666b8',
] as const;

