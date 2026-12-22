/**
 * SVG weapon silhouettes for HUD display.
 *
 * Each silhouette is a 40x16 inline SVG rendered in terminal green.
 * Used in the bottom-right HUD panel next to weapon name/ammo.
 */

const SVG_OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 16" width="40" height="16" class="hud-weapon-svg">';
const SVG_CLOSE = '</svg>';
const C = 'var(--terminal-text, #88cc88)';
const CD = 'var(--terminal-text-dim, #557755)';

/** Simple path-based silhouettes per weapon type. */
const SILHOUETTES: Record<string, string> = {
  knife: `${SVG_OPEN}
    <rect x="4" y="6" width="14" height="4" rx="1" fill="${C}"/>
    <polygon points="18,5 32,7.5 32,8.5 18,11" fill="${C}"/>
    <circle cx="6" cy="8" r="2" fill="${CD}"/>
  ${SVG_CLOSE}`,

  katana: `${SVG_OPEN}
    <rect x="2" y="7" width="8" height="3" rx="1" fill="${CD}"/>
    <polygon points="10,6 38,7.5 38,8.5 10,10" fill="${C}"/>
    <rect x="9" y="5" width="2" height="6" rx="0.5" fill="${C}"/>
  ${SVG_CLOSE}`,

  pistol: `${SVG_OPEN}
    <rect x="6" y="4" width="20" height="5" rx="1" fill="${C}"/>
    <rect x="12" y="9" width="6" height="5" rx="1" fill="${C}"/>
    <rect x="24" y="5" width="8" height="3" rx="0.5" fill="${CD}"/>
    <circle cx="8" cy="6.5" r="1.5" fill="${CD}"/>
  ${SVG_CLOSE}`,

  shotgun: `${SVG_OPEN}
    <rect x="2" y="5" width="10" height="6" rx="1" fill="${CD}"/>
    <rect x="12" y="6" width="26" height="4" rx="1" fill="${C}"/>
    <rect x="8" y="9" width="5" height="4" rx="1" fill="${C}"/>
    <rect x="14" y="5" width="3" height="1" fill="${CD}"/>
  ${SVG_CLOSE}`,

  mg: `${SVG_OPEN}
    <rect x="2" y="4" width="12" height="7" rx="1" fill="${C}"/>
    <rect x="14" y="5" width="24" height="5" rx="1" fill="${C}"/>
    <rect x="10" y="9" width="5" height="5" rx="1" fill="${CD}"/>
    <rect x="20" y="3" width="8" height="2" rx="0.5" fill="${CD}"/>
    <rect x="36" y="6" width="3" height="3" rx="0.5" fill="${CD}"/>
  ${SVG_CLOSE}`,

  sniper: `${SVG_OPEN}
    <rect x="2" y="5" width="10" height="6" rx="1" fill="${CD}"/>
    <rect x="12" y="6" width="27" height="3" rx="0.5" fill="${C}"/>
    <rect x="8" y="9" width="4" height="5" rx="1" fill="${C}"/>
    <circle cx="32" cy="4" r="3" fill="none" stroke="${C}" stroke-width="1"/>
    <line x1="32" y1="2" x2="32" y2="6" stroke="${CD}" stroke-width="0.5"/>
    <line x1="30" y1="4" x2="34" y2="4" stroke="${CD}" stroke-width="0.5"/>
  ${SVG_CLOSE}`,

  crossbow: `${SVG_OPEN}
    <rect x="10" y="6" width="22" height="3" rx="0.5" fill="${C}"/>
    <line x1="10" y1="1" x2="10" y2="15" stroke="${C}" stroke-width="2"/>
    <line x1="4" y1="2" x2="10" y2="7" stroke="${C}" stroke-width="1.5"/>
    <line x1="4" y1="14" x2="10" y2="9" stroke="${C}" stroke-width="1.5"/>
    <polygon points="32,6 38,7.5 32,9" fill="${CD}"/>
  ${SVG_CLOSE}`,

  rocket_launcher: `${SVG_OPEN}
    <rect x="2" y="4" width="8" height="8" rx="2" fill="${CD}"/>
    <rect x="10" y="5" width="24" height="6" rx="1" fill="${C}"/>
    <rect x="34" y="4" width="4" height="8" rx="1" fill="${C}"/>
    <circle cx="36" cy="8" r="2.5" fill="none" stroke="${CD}" stroke-width="1"/>
  ${SVG_CLOSE}`,

  throwing_stars: `${SVG_OPEN}
    <polygon points="20,2 22,6 26,6 23,9 24,14 20,11 16,14 17,9 14,6 18,6" fill="${C}"/>
    <circle cx="20" cy="8" r="1.5" fill="${CD}"/>
  ${SVG_CLOSE}`,

  banana_peel: `${SVG_OPEN}
    <path d="M12,12 Q8,4 14,3 Q18,2 20,6 Q22,2 26,3 Q32,4 28,12 Z" fill="${C}" opacity="0.9"/>
    <ellipse cx="20" cy="11" rx="4" ry="2" fill="${CD}"/>
  ${SVG_CLOSE}`,

  mine: `${SVG_OPEN}
    <circle cx="20" cy="9" r="6" fill="${C}"/>
    <circle cx="20" cy="9" r="3" fill="${CD}"/>
    <rect x="18" y="2" width="4" height="3" rx="1" fill="${C}"/>
  ${SVG_CLOSE}`,

  firecracker: `${SVG_OPEN}
    <rect x="14" y="4" width="12" height="10" rx="2" fill="${C}"/>
    <rect x="18" y="1" width="1" height="4" fill="${CD}"/>
    <circle cx="18.5" cy="1" r="1.5" fill="${C}" opacity="0.7"/>
    <line x1="16" y1="9" x2="24" y2="9" stroke="${CD}" stroke-width="0.8"/>
  ${SVG_CLOSE}`,
};

/** Returns SVG markup for a weapon silhouette, or empty string if unknown. */
export function getWeaponSilhouette(weaponType: string): string {
  return SILHOUETTES[weaponType] ?? '';
}
