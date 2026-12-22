/**
 * Prestige progression UI fragments — main-menu rank badge and the
 * game-over XP section (count-up + rank-up banner + unlock hints).
 *
 * The game-over section is injected asynchronously into the
 * #gameover-progression container once the run result resolves,
 * because XP grants arrive after the GAME_OVER screen renders.
 */

import { getNextRank, getRankForXp } from '@shared/progression/xp-calculator';

import { getCachedProgressionXp, type ProgressionRunUpdate } from '../../game/progression/progression-store';
import { t } from '../../i18n/translator';

/** Percent progress inside the current rank window (0-100). */
function rankWindowPercent(xp: number, rankFloor: number, nextRankXp: number | null): number {
  if (nextRankXp === null || nextRankXp <= rankFloor) return 100;
  const pct = ((xp - rankFloor) / (nextRankXp - rankFloor)) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

/** Small rank badge with mini XP bar for the main menu (sync, cache-based). */
export function renderRankBadge(): string {
  const xp = getCachedProgressionXp();
  const rank = getRankForXp(xp);
  const next = getNextRank(xp);
  const pct = rankWindowPercent(xp, rank.xpRequired, next?.xpRequired ?? null);
  const rankName = t(`rank.${rank.id}`);
  const label = `${t('prestige.rank')}: ${rankName}`;
  return `
        <div class="menu-entry-item" role="status" aria-label="${label}"
             style="animation-delay:0.18s; display:flex; flex-direction:column; align-items:center; gap:4px">
          <span style="font-size: var(--text-caption); color: var(--accent-primary);
                       font-family: monospace; letter-spacing: 0.08em; text-transform: uppercase">
            ${label}
          </span>
          <span aria-hidden="true"
                style="display:inline-block; width:140px; height:4px; background: var(--bg-elevated);
                       border:1px solid var(--border-default); border-radius: var(--radius-sm); overflow:hidden">
            <span style="display:block; width:${String(pct)}%; height:100%; background: var(--accent-primary)"></span>
          </span>
        </div>`;
}

/** HTML for the game-over progression block. Bar starts at pre-run percent. */
function renderProgressionResult(update: ProgressionRunUpdate): string {
  const oldXp = Math.max(update.rank.xpRequired, update.totalXp - update.xpGained);
  const startPct = rankWindowPercent(oldXp, update.rank.xpRequired, update.nextRankXp);
  const rankName = t(`rank.${update.rank.id}`);

  const rankUpBanner = update.rankUp
    ? `<div style="font-family: monospace; font-weight: 900; letter-spacing: 0.15em; text-align: center;
                   color: var(--currency-bright); text-shadow: 0 0 12px var(--currency-glow);
                   font-size: var(--text-body)">${t('prestige.rankUp')}</div>`
    : '';

  const nextRank = getNextRank(update.totalXp);
  const nextLine = nextRank
    ? `<div style="font-size: var(--text-caption); color: var(--text-tertiary); text-align: center">
         ${t('prestige.nextRank', { rank: t(`rank.${nextRank.id}`) })} — ${String(update.totalXp)} / ${String(nextRank.xpRequired)} ${t('prestige.xp')}
       </div>`
    : `<div style="font-size: var(--text-caption); color: var(--text-tertiary); text-align: center">
         ${t('prestige.maxRank')}
       </div>`;

  const unlockLines = update.newUnlocks
    .map(
      () =>
        `<div style="font-size: var(--text-caption); color: var(--accent-primary); text-align: center">
           ${t('prestige.unlockColor')}
         </div>`,
    )
    .join('');

  return `
    <div style="border-top: 1px solid var(--border-default); margin-top: 0.5rem; padding-top: 0.75rem;
                display: flex; flex-direction: column; gap: 6px">
      ${rankUpBanner}
      <div style="display: flex; justify-content: space-between; align-items: baseline; font-family: monospace">
        <span style="font-size: var(--text-caption); color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.08em">
          ${t('prestige.rank')}: <span style="color: var(--accent-primary)">${rankName}</span>
        </span>
        <span id="prestige-xp-counter" style="color: var(--currency-bright); font-weight: 700">
          ${t('prestige.xpGained', { xp: '0' })}
        </span>
      </div>
      <div aria-hidden="true"
           style="width: 100%; height: 6px; background: var(--bg-elevated); border: 1px solid var(--border-default);
                  border-radius: var(--radius-sm); overflow: hidden">
        <div id="prestige-xp-bar"
             style="width: ${String(startPct)}%; height: 100%; background: var(--accent-primary);
                    transition: width 900ms ease-out"></div>
      </div>
      ${nextLine}
      ${unlockLines}
    </div>`;
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Animate the "+N XP" counter and grow the bar to the post-run percent. */
function animateProgression(update: ProgressionRunUpdate): void {
  const counter = document.getElementById('prestige-xp-counter');
  const bar = document.getElementById('prestige-xp-bar');
  const endPct = rankWindowPercent(update.totalXp, update.rank.xpRequired, update.nextRankXp);

  if (prefersReducedMotion()) {
    if (counter) counter.textContent = t('prestige.xpGained', { xp: String(update.xpGained) });
    if (bar) bar.style.width = `${String(endPct)}%`;
    return;
  }

  const durationMs = 900;
  const start = performance.now();
  const tick = (now: number): void => {
    const progress = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
    if (counter) {
      counter.textContent = t('prestige.xpGained', { xp: String(Math.round(update.xpGained * eased)) });
    }
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // Bar animates via its CSS width transition
  requestAnimationFrame(() => {
    if (bar) bar.style.width = `${String(endPct)}%`;
  });
}

/**
 * Inject the progression result into the game-over screen.
 * Retries briefly (up to ~3s) until the #gameover-progression container
 * exists — the async XP grant can resolve before OR after the render.
 */
export function showProgressionResult(update: ProgressionRunUpdate): void {
  const maxAttempts = 30;
  let attempts = 0;
  const tryInject = (): void => {
    const container = document.getElementById('gameover-progression');
    if (container) {
      container.innerHTML = renderProgressionResult(update);
      animateProgression(update);
      return;
    }
    attempts++;
    if (attempts < maxAttempts) {
      window.setTimeout(tryInject, 100);
    }
  };
  tryInject();
}
