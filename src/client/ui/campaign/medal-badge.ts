/**
 * Medal badges as inline SVG.
 *
 * Drawn rather than generated: three small, flat shapes read better at 20 px
 * than any AI-generated insignia would, they cost nothing to ship, and they
 * recolour with the theme. The same reasoning kept the rank insignia out of the
 * asset budget (see `docs/design/asset-prompts.md`).
 */

export type MedalTier = 'bronze' | 'silver' | 'gold';

/** Ribbon and disc colours per tier. */
const MEDAL_COLORS: Record<MedalTier, { disc: string; rim: string; ribbon: string }> = {
  bronze: { disc: '#a8703c', rim: '#7a4f28', ribbon: '#6b4423' },
  silver: { disc: '#c9d0d8', rim: '#8e979f', ribbon: '#6f767d' },
  gold: { disc: '#e8c14a', rim: '#b8912a', ribbon: '#8a6d1f' },
};

/**
 * A medal badge sized to `size` (CSS length).
 *
 * `aria-hidden` because every call site pairs it with a visible text label —
 * a screen reader announcing "gold medal gold" is worse than announcing it once.
 */
export function medalBadgeSvg(tier: MedalTier, size = '20px'): string {
  const c = MEDAL_COLORS[tier];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}"
    class="medal-badge medal-badge-${tier}" aria-hidden="true" focusable="false">
    <path d="M7 2 L10 9 L14 9 L17 2" stroke="${c.ribbon}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <circle cx="12" cy="15" r="6.5" fill="${c.disc}" stroke="${c.rim}" stroke-width="1.5"/>
    <circle cx="12" cy="15" r="3.2" fill="none" stroke="${c.rim}" stroke-width="1" opacity="0.7"/>
  </svg>`;
}

/** i18n key for a tier's label. */
export function medalLabelKey(tier: MedalTier): string {
  return `campaign.medal.${tier}`;
}
