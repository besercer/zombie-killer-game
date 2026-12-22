import { PLAYER_COLORS_CSS } from '@shared/game/components/player-colors';

import { t } from '../../i18n/translator';
import { escapeHtml } from '../escape-html';

import { buildAmmoPips, buildShieldPips, hpColor, renderHudHtml } from './hud-html';
import type { HudData } from './hud-types';
import { BANNER_DURATION, PING_WARN_THRESHOLD } from './hud-types';
import { getWeaponSilhouette } from './weapon-silhouettes';

/** Boss types with generated splash artwork under /images/boss-<type>.webp. */
const BOSS_SPLASH_TYPES = new Set(['brute', 'necromancer', 'hivemind']);

// Re-export types for consumers
export type { HudData, RemotePlayerHudData } from './hud-types';

/**
 * HUD Overlay — renders game stats as DOM elements over the canvas.
 * Renders into `#ui-overlay` with pointer-events: none (clicks pass through).
 *
 * Displays: HP bar, Ammo, Weapon name, Reload bar, Wave info, Currency, Wave Banner.
 * Multi-player: shows mini HP bars for all remote players + revive prompt.
 * All updates via CSS transforms/properties to avoid DOM reflow per frame.
 *
 * @see STORY-7.3, STORY-7.4, STORY-62
 */
export class HudOverlay {
  private readonly root: HTMLElement;
  private readonly hpBar: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly hpContainer: HTMLElement;
  private readonly ammoText: HTMLElement;
  private readonly weaponText: HTMLElement;
  private readonly reloadBar: HTMLElement;
  private readonly reloadContainer: HTMLElement;
  private readonly waveText: HTMLElement;
  private readonly zombieText: HTMLElement;
  private readonly currencyText: HTMLElement;
  private readonly bannerElement: HTMLElement;
  private readonly pingElement: HTMLElement;
  private readonly downedOverlay: HTMLElement;
  private readonly revivePrompt: HTMLElement;
  private readonly teamPanel: HTMLElement;
  private readonly grenadeText: HTMLElement;
  private readonly killText: HTMLElement;
  private readonly prepCountdown: HTMLElement;
  private readonly seedText: HTMLElement;
  private readonly bossBarContainer: HTMLElement;
  private readonly bossBarFill: HTMLElement;
  private readonly bossNameText: HTMLElement;
  private readonly objectiveContainer: HTMLElement;
  private readonly objectiveText: HTMLElement;
  private readonly objectiveBar: HTMLElement;
  private readonly shopHint: HTMLElement;
  private readonly readyPrompt: HTMLElement;
  private readonly prepBar: HTMLElement;
  private readonly prepBarFill: HTMLElement;
  private readonly lowAmmoEl: HTMLElement;
  private readonly modifierText: HTMLElement;
  private readonly disconnectOverlay: HTMLElement;
  private readonly disconnectTitle: HTMLElement;
  private readonly disconnectDetail: HTMLElement;
  private readonly disconnectBtn: HTMLElement;
  private readonly streakBanner: HTMLElement;
  private readonly spectatorCountEl: HTMLElement;
  private readonly liveStatsPanel: HTMLElement;
  private readonly liveAccuracy: HTMLElement;
  private readonly liveDamage: HTMLElement;
  private readonly liveKillsPerMin: HTMLElement;
  private readonly weaponSilhouette: HTMLElement;
  private readonly ammoPipsEl: HTMLElement;
  private readonly shieldPipsEl: HTMLElement;
  private readonly hpSrAlert: HTMLElement;
  private streakTimerId: ReturnType<typeof setTimeout> | null = null;

  private lastHpPercent = -1;
  private lastHpCritical = false;
  private lastShieldKey = '';
  private lastAmmoInMag = -1;
  private lastMagazineSize = -1;
  private lastAmmo = '';
  private lastWeapon = '';
  private lastReloadPercent = -1;
  private lastWaveText = '';
  private lastZombieText = '';
  private lastCurrency = -1;
  private lastGrenadeText = '';
  private lastKillText = '';
  private lastPingText = '';
  private lastDownedState = false;
  private lastRevivePrompt = false;
  private lastRemotePlayerCount = -1;
  private lastPrepCountdown = '';
  private lastBossHpPercent = -1;
  private lastBossName = '';
  private bossBarFadeTimer = 0;
  private lastBossEnraged = false;
  private lastObjectiveText = '';
  private lastObjectivePercent = -1;
  private lastShopHintVisible = false;
  private lastAccuracyText = '';
  private lastDamageText = '';
  private lastKillsPerMinText = '';
  private lastDamageValue = 0;
  private lastWeaponType = '';
  private bannerTimerId: ReturnType<typeof setTimeout> | null = null;
  private readyCallback: (() => void) | null = null;
  private disconnectAction: (() => void) | null = null;

  /** Ping value updated at most once per second. */
  private pingMs = -1;
  private pingUpdateTimer = 0;

  constructor(container: HTMLElement) {
    this.root = container;
    this.root.innerHTML = renderHudHtml();

    this.hpBar = this.el('hud-hp-bar');
    this.hpText = this.el('hud-hp-text');
    this.hpContainer = this.el('hud-hp');
    this.ammoText = this.el('hud-ammo');
    this.weaponText = this.el('hud-weapon');
    this.reloadBar = this.el('hud-reload-bar');
    this.reloadContainer = this.el('hud-reload');
    this.waveText = this.el('hud-wave');
    this.zombieText = this.el('hud-zombies');
    this.currencyText = this.el('hud-currency');
    this.bannerElement = this.el('hud-banner');
    this.pingElement = this.el('hud-ping');
    this.downedOverlay = this.el('hud-downed-overlay');
    this.revivePrompt = this.el('hud-revive-prompt');
    this.teamPanel = this.el('hud-team-panel');
    this.grenadeText = this.el('hud-grenades');
    this.killText = this.el('hud-kills');
    this.prepCountdown = this.el('hud-prep-countdown');
    this.seedText = this.el('hud-seed');
    this.bossBarContainer = this.el('hud-boss-bar');
    this.bossBarFill = this.el('hud-boss-bar-fill');
    this.bossNameText = this.el('hud-boss-name');
    this.objectiveContainer = this.el('hud-objective');
    this.objectiveText = this.el('hud-objective-text');
    this.objectiveBar = this.el('hud-objective-bar');
    this.modifierText = this.el('hud-modifier');
    this.shopHint = this.el('hud-shop-hint');
    this.readyPrompt = this.el('hud-ready-prompt');
    this.prepBar = this.el('hud-prep-bar');
    this.prepBarFill = this.el('hud-prep-bar-fill');
    this.lowAmmoEl = this.el('hud-low-ammo');
    this.disconnectOverlay = this.el('hud-disconnect-overlay');
    this.disconnectTitle = this.el('hud-disconnect-title');
    this.disconnectDetail = this.el('hud-disconnect-detail');
    this.disconnectBtn = this.el('hud-disconnect-btn');
    this.streakBanner = this.el('hud-streak-banner');
    this.spectatorCountEl = this.el('hud-spectator-count');
    this.liveStatsPanel = this.el('hud-live-stats');
    this.liveAccuracy = this.el('hud-live-accuracy');
    this.liveDamage = this.el('hud-live-damage');
    this.liveKillsPerMin = this.el('hud-live-kpm');
    this.weaponSilhouette = this.el('hud-weapon-silhouette');
    this.ammoPipsEl = this.el('hud-ammo-pips');
    this.shieldPipsEl = this.el('hud-shield-pips');
    this.hpSrAlert = this.el('hud-hp-sr-alert');

    // Ping hidden by default (singleplayer has no ping)
    this.pingElement.style.display = 'none';
    this.downedOverlay.style.display = 'none';
    this.revivePrompt.style.display = 'none';
    this.teamPanel.style.display = 'none';
    this.prepCountdown.style.display = 'none';
    this.bossBarContainer.style.display = 'none';
    this.objectiveContainer.style.display = 'none';
    this.shopHint.style.display = 'none';
    this.readyPrompt.style.display = 'none';
    this.prepBar.style.display = 'none';
    this.lowAmmoEl.style.display = 'none';

    // Wire "Ready" button click
    this.readyPrompt.addEventListener('click', () => {
      this.readyCallback?.();
    });

    // Wire disconnect button click
    this.disconnectBtn.addEventListener('click', () => {
      this.disconnectAction?.();
    });
  }

  show(): void {
    this.root.style.display = '';
  }

  hide(): void {
    this.root.style.display = 'none';
    this.dismissBanner();
  }

  /** Show or hide spectator count badge in the HUD. */
  setSpectatorCount(count: number): void {
    if (count > 0) {
      this.spectatorCountEl.textContent = `\u{1F441} ${String(count)}`;
      this.spectatorCountEl.style.display = '';
    } else {
      this.spectatorCountEl.style.display = 'none';
    }
  }

  /** Show a centered banner (e.g., "Wave 3") with fade-in/out animation. */
  showBanner(text: string, durationMs = BANNER_DURATION): void {
    this.dismissBanner();
    this.bannerElement.textContent = text;
    this.bannerElement.style.display = '';
    this.bannerElement.style.animation = 'wave-banner-in var(--duration-normal) var(--ease-out) forwards';

    this.bannerTimerId = setTimeout(() => {
      this.bannerElement.style.animation = 'wave-banner-out var(--duration-normal) var(--ease-smooth) forwards';
      this.bannerTimerId = setTimeout(() => {
        this.bannerElement.style.display = 'none';
        this.bannerTimerId = null;
      }, 250);
    }, durationMs);
  }

  /** Boss announcement banner with splash artwork background.
   * Safe: bossType is a config id checked against a known list; texts come from i18n. */
  showBossBanner(bossType: string, title: string, subtitle: string, durationMs = 3500): void {
    this.dismissBanner();
    this.bannerElement.innerHTML =
      `<span class="boss-banner-title">${title}</span><span class="boss-banner-subtitle">${subtitle}</span>`;
    this.bannerElement.classList.add('hud-banner--boss');
    if (BOSS_SPLASH_TYPES.has(bossType)) {
      this.bannerElement.style.backgroundImage =
        `linear-gradient(to right, rgb(8 5 10 / 0.92) 20%, rgb(8 5 10 / 0.45) 60%, rgb(8 5 10 / 0.2)),` +
        ` url('/images/boss-${bossType}.webp')`;
    }
    this.bannerElement.style.display = '';
    this.bannerElement.style.animation = 'wave-banner-pop 400ms var(--ease-out) forwards';

    this.bannerTimerId = setTimeout(() => {
      this.bannerElement.style.animation = 'wave-banner-out var(--duration-normal) var(--ease-smooth) forwards';
      this.bannerTimerId = setTimeout(() => {
        this.dismissBanner();
      }, 250);
    }, durationMs);
  }

  /** Show the wave-complete pop-art banner with title + count-up stats.
   * Safe: title comes from i18n (trusted), kills/gold are numbers. */
  showWaveCompleteBanner(
    title: string,
    stats: string,
    durationMs = 3500,
    opts?: { kills?: number; gold?: number; perfect?: boolean },
  ): void {
    this.dismissBanner();
    const perfectBadge = opts?.perfect
      ? '<span class="banner-perfect">PERFEKT!</span>'
      : '';
    this.bannerElement.innerHTML =
      `<span>${title}</span>${perfectBadge}<span class="banner-stats">${stats}</span>`;
    this.bannerElement.classList.add('hud-banner--wave-complete');
    this.bannerElement.style.display = '';
    this.bannerElement.style.animation = 'wave-banner-pop 400ms var(--ease-out) forwards';

    // Gold screen flash
    this.showGoldFlash();

    // Count-up animation for stats
    if (opts?.kills !== undefined || opts?.gold !== undefined) {
      this.animateCountUp(opts.kills ?? 0, opts.gold ?? 0);
    }

    this.bannerTimerId = setTimeout(() => {
      this.bannerElement.style.animation = 'wave-banner-pop-out 250ms var(--ease-smooth) forwards';
      this.bannerTimerId = setTimeout(() => {
        this.bannerElement.style.display = 'none';
        this.bannerElement.classList.remove('hud-banner--wave-complete');
        this.bannerElement.innerHTML = '';
        this.bannerTimerId = null;
      }, 250);
    }, durationMs);
  }

  /** Brief gold screen flash (200ms, alpha 0.15). */
  private showGoldFlash(): void {
    let flash = document.getElementById('hud-gold-flash');
    if (!flash) {
      flash = document.createElement('div');
      flash.id = 'hud-gold-flash';
      flash.className = 'hud-gold-flash';
      document.body.appendChild(flash);
    }
    flash.style.display = '';
    flash.style.animation = 'none';
    void flash.offsetWidth;
    flash.style.animation = 'gold-flash 200ms ease-out forwards';
  }

  /** Count-up animation: numbers count from 0 to final in ~1s. */
  private animateCountUp(targetKills: number, targetGold: number): void {
    const statsEl = this.bannerElement.querySelector('.banner-stats');
    if (!statsEl) return;
    const startTime = performance.now();
    const duration = 1000;

    const step = () => {
      const elapsed = performance.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
      const currentKills = Math.round(targetKills * eased);
      const currentGold = Math.round(targetGold * eased);
      statsEl.textContent = `${String(currentKills)} Kills | $${String(currentGold)}`;
      if (progress < 1) {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  }

  /**
   * Show a kill-streak banner at bottom-center with UT99-style expanding text.
   * Golden color for high tiers (>= 3), white for low tiers.
   * New streaks replace old ones immediately.
   *
   * @param text   Localized streak name (e.g., "DOUBLE KILL!")
   * @param tierIndex  0-based tier index (0=double, 1=multi, ..., 5=god_like)
   */
  showStreakBanner(text: string, tierIndex: number): void {
    if (this.streakTimerId !== null) {
      clearTimeout(this.streakTimerId);
      this.streakTimerId = null;
    }

    this.streakBanner.textContent = text;
    this.streakBanner.style.display = '';

    // Gold for high tiers (mega kill+), white for low
    const isHighTier = tierIndex >= 2;
    this.streakBanner.classList.toggle('hud-streak--gold', isHighTier);

    // Restart animation by removing and re-adding
    this.streakBanner.style.animation = 'none';
    // Force reflow to reset animation
    void this.streakBanner.offsetWidth;
    this.streakBanner.style.animation = 'streak-pop 300ms var(--ease-out) forwards';

    this.streakTimerId = setTimeout(() => {
      this.streakBanner.style.animation = 'streak-fade-out 200ms var(--ease-smooth) forwards';
      this.streakTimerId = setTimeout(() => {
        this.streakBanner.style.display = 'none';
        this.streakBanner.classList.remove('hud-streak--gold');
        this.streakTimerId = null;
      }, 200);
    }, 1500);
  }

  /** Show a persistent disconnect overlay with title, detail, and action button. */
  showDisconnectOverlay(title: string, detail: string, buttonLabel: string, onAction: () => void): void {
    this.disconnectTitle.textContent = title;
    this.disconnectDetail.textContent = detail;
    this.disconnectBtn.textContent = buttonLabel;
    this.disconnectOverlay.style.display = '';
    this.disconnectOverlay.style.pointerEvents = 'auto';
    this.disconnectAction = onAction;
    this.disconnectBtn.focus();
  }

  /** Hide the disconnect overlay. */
  hideDisconnectOverlay(): void {
    this.disconnectOverlay.style.display = 'none';
    this.disconnectOverlay.style.pointerEvents = '';
  }

  /**
   * Update the displayed ping value.
   *
   * Call with the latest round-trip time in milliseconds.
   * Pass -1 to hide the ping indicator (singleplayer mode).
   * The DOM is only updated once per second to avoid churn.
   *
   * @param ms  Round-trip latency in milliseconds, or -1 to hide.
   * @param dt  Delta time in milliseconds since last frame (for throttling).
   */
  updatePing(ms: number, dt: number): void {
    this.pingMs = ms;
    this.pingUpdateTimer += dt;

    // Refresh display at most once per second
    if (this.pingUpdateTimer < 1000) return;
    this.pingUpdateTimer = 0;

    if (ms < 0) {
      this.pingElement.style.display = 'none';
      this.lastPingText = '';
      return;
    }

    const text = t('hud.ping', { ms });
    if (text === this.lastPingText) return;
    this.lastPingText = text;

    this.pingElement.textContent = text;
    this.pingElement.style.display = '';
    this.pingElement.style.color = ms > PING_WARN_THRESHOLD
      ? 'var(--hp-critical)'
      : 'var(--text-muted)';
  }

  /** Immediately dismiss any active banner. */
  dismissBanner(): void {
    if (this.bannerTimerId !== null) {
      clearTimeout(this.bannerTimerId);
      this.bannerTimerId = null;
    }
    this.bannerElement.style.display = 'none';
    this.bannerElement.style.animation = '';
    this.bannerElement.classList.remove('hud-banner--wave-complete');
    this.bannerElement.classList.remove('hud-banner--boss');
    this.bannerElement.style.backgroundImage = '';
    this.bannerElement.innerHTML = '';

    // Also dismiss streak banner
    if (this.streakTimerId !== null) {
      clearTimeout(this.streakTimerId);
      this.streakTimerId = null;
    }
    this.streakBanner.style.display = 'none';
    this.streakBanner.classList.remove('hud-streak--gold');
  }

  /** Show or hide the wave modifier indicator in the HUD. */
  setModifier(modifier: string | undefined, color?: string): void {
    if (modifier) {
      this.modifierText.textContent = t(`modifier.${modifier}`);
      this.modifierText.style.display = '';
      this.modifierText.style.color = color ?? 'var(--terminal-text-bright)';
      this.modifierText.style.textShadow = color ? `0 0 8px ${color}` : '0 0 6px var(--terminal-glow)';
    } else {
      this.modifierText.style.display = 'none';
      this.modifierText.textContent = '';
    }
  }

  /** Set the callback fired when the player clicks "Ready" during PREP phase. */
  setReadyCallback(cb: () => void): void {
    this.readyCallback = cb;
  }

  /** Reset all cached values to force full re-render on next update. */
  resetCache(): void {
    this.lastHpPercent = -1;
    this.lastShieldKey = '';
    this.lastAmmo = '';
    this.lastAmmoInMag = -1;
    this.lastMagazineSize = -1;
    this.lastWeapon = '';
    this.lastReloadPercent = -1;
    this.lastWaveText = '';
    this.lastZombieText = '';
    this.lastCurrency = -1;
    this.lastGrenadeText = '';
    this.lastKillText = '';
    this.lastPingText = '';
    this.lastDownedState = false;
    this.lastRevivePrompt = false;
    this.lastRemotePlayerCount = -1;
    this.lastPrepCountdown = '';
    this.lastBossHpPercent = -1;
    this.lastBossName = '';
    this.bossBarFadeTimer = 0;
    this.lastBossEnraged = false;
    this.lastObjectiveText = '';
    this.lastObjectivePercent = -1;
    this.lastAccuracyText = '';
    this.lastDamageText = '';
    this.lastKillsPerMinText = '';
    this.lastDamageValue = 0;
    this.lastWeaponType = '';
    this.dismissBanner();
    this.downedOverlay.style.display = 'none';
    this.revivePrompt.style.display = 'none';
    this.prepCountdown.style.display = 'none';
    this.prepCountdown.classList.remove('hud-prep-urgent');
    this.hpContainer.classList.remove('hud-hp-critical');
    this.bossBarContainer.style.display = 'none';
    this.bossBarContainer.classList.remove('hud-boss-bar-fadeout');
    this.objectiveContainer.style.display = 'none';
    this.shopHint.style.display = 'none';
    this.readyPrompt.style.display = 'none';
    this.prepBar.style.display = 'none';
    this.lowAmmoEl.style.display = 'none';
    this.lastShopHintVisible = false;
  }

  update(data: HudData): void {
    // HP bar — only update DOM when value changes
    const hpPercent = data.maxHp > 0 ? Math.max(0, data.currentHp / data.maxHp) : 0;
    if (hpPercent !== this.lastHpPercent) {
      this.lastHpPercent = hpPercent;
      this.hpBar.style.transform = `scaleX(${String(hpPercent)})`;
      this.hpBar.style.backgroundColor = hpColor(hpPercent);
      this.hpText.textContent = data.isDowned
        ? t('hud.downed')
        : String(Math.max(0, Math.ceil(data.currentHp)));

      // Critical pulse animation + screen reader announcement
      const isCritical = hpPercent <= 0.25 && hpPercent > 0 && !data.isDowned;
      if (isCritical) {
        this.hpContainer.classList.add('hud-hp-critical');
        if (!this.lastHpCritical) {
          this.hpSrAlert.textContent = t('hud.hpCritical');
        }
      } else {
        this.hpContainer.classList.remove('hud-hp-critical');
        if (this.lastHpCritical) {
          this.hpSrAlert.textContent = '';
        }
      }
      this.lastHpCritical = isCritical;
    }

    // Armor pips next to the HP value (hidden while the player carries no shield)
    const shield = data.shield ?? 0;
    const shieldMax = data.shieldMax ?? 0;
    const shieldKey = String(shield) + '|' + String(shieldMax);
    if (shieldKey !== this.lastShieldKey) {
      this.lastShieldKey = shieldKey;
      const pips = buildShieldPips(shield, shieldMax);
      this.shieldPipsEl.style.display = pips === '' ? 'none' : '';
      this.shieldPipsEl.innerHTML = pips;
    }

    // Downed overlay
    const isDowned = data.isDowned ?? false;
    if (isDowned !== this.lastDownedState) {
      this.lastDownedState = isDowned;
      this.downedOverlay.style.display = isDowned ? '' : 'none';
      // Show DOWNED text instead of HP value
      this.hpText.textContent = isDowned
        ? t('hud.downed')
        : String(Math.max(0, Math.ceil(data.currentHp)));
    }

    // Revive prompt
    if (data.showRevivePrompt !== this.lastRevivePrompt) {
      this.lastRevivePrompt = data.showRevivePrompt ?? false;
      this.revivePrompt.style.display = this.lastRevivePrompt ? '' : 'none';
    }

    // Ammo (hidden when downed or melee, magazine pips + reserve number for ranged)
    const isMelee = data.magazineSize === 0 && data.reserveAmmo === 0;
    if (data.isDowned || isMelee) {
      if (this.lastAmmo !== '') {
        this.lastAmmo = '';
        this.lastAmmoInMag = -1;
        this.lastMagazineSize = -1;
        this.ammoText.style.display = 'none';
        this.ammoPipsEl.style.display = 'none';
        this.ammoText.classList.remove('hud-ammo-low', 'hud-ammo-empty');
      }
    } else {
      const ammoStr = String(data.ammoInMag) + '|' + String(data.reserveAmmo);
      if (ammoStr !== this.lastAmmo) {
        this.lastAmmo = ammoStr;
        this.ammoText.style.display = '';
        this.ammoText.textContent = '/ ' + String(data.reserveAmmo);

        // Low ammo warning colors
        const isEmpty = data.reserveAmmo === 0 && data.ammoInMag === 0;
        const isLow = !isEmpty && data.reserveAmmo < data.magazineSize;
        this.ammoText.classList.toggle('hud-ammo-empty', isEmpty);
        this.ammoText.classList.toggle('hud-ammo-low', isLow);
      }

      // Magazine pips: update only when ammo or mag size changes
      if (data.ammoInMag !== this.lastAmmoInMag || data.magazineSize !== this.lastMagazineSize) {
        this.lastAmmoInMag = data.ammoInMag;
        this.lastMagazineSize = data.magazineSize;
        this.ammoPipsEl.style.display = '';
        this.ammoPipsEl.innerHTML = buildAmmoPips(data.ammoInMag, data.magazineSize);
      }
    }

    // Weapon name + upgrade stars
    const upgrades = data.upgradeLevels ?? {};
    const totalStars = (upgrades['damage'] ?? 0)
      + (upgrades['fireRate'] ?? 0)
      + (upgrades['magazineSize'] ?? 0);
    const weaponLabel = totalStars > 0
      ? data.weaponName.toUpperCase() + ' ' + '\u2605'.repeat(totalStars)
      : data.weaponName.toUpperCase();
    if (weaponLabel !== this.lastWeapon) {
      this.lastWeapon = weaponLabel;
      this.weaponText.textContent = weaponLabel;
    }

    // Weapon silhouette SVG (update only when weapon type changes)
    const wType = data.weaponType ?? '';
    if (wType !== this.lastWeaponType) {
      this.lastWeaponType = wType;
      this.weaponSilhouette.innerHTML = getWeaponSilhouette(wType);
    }

    // Reload bar
    const reloadPercent = data.reloadTimeMs > 0 && data.reloadTimer > 0
      ? 1 - (data.reloadTimer / data.reloadTimeMs)
      : -1;
    if (reloadPercent !== this.lastReloadPercent) {
      this.lastReloadPercent = reloadPercent;
      if (reloadPercent >= 0 && !data.isDowned) {
        this.reloadContainer.classList.add('hud-reload-visible');
        this.reloadBar.style.transform = `scaleX(${String(reloadPercent)})`;
      } else {
        this.reloadContainer.classList.remove('hud-reload-visible');
      }
    }

    // Wave info
    const waveStr = t('hud.wave', { wave: data.waveNumber });
    if (waveStr !== this.lastWaveText) {
      this.lastWaveText = waveStr;
      this.waveText.textContent = waveStr;
    }

    // Zombie counter (hide during PREP when total=0, blink when 1 remaining)
    let zombieStr: string;
    if (data.zombiesTotal === 0) {
      zombieStr = ''; // PREP phase — hide counter
    } else if (data.zombiesRemaining === 0) {
      zombieStr = t('hud.waveComplete');
    } else {
      zombieStr = String(data.zombiesRemaining) + ' / ' + String(data.zombiesTotal);
    }
    if (zombieStr !== this.lastZombieText) {
      this.lastZombieText = zombieStr;
      this.zombieText.textContent = zombieStr;
      if (data.zombiesRemaining === 1 && data.zombiesTotal > 1) {
        this.zombieText.classList.add('hud-last-zombie');
      } else {
        this.zombieText.classList.remove('hud-last-zombie');
      }
    }

    // Currency
    if (data.currency !== this.lastCurrency) {
      this.lastCurrency = data.currency;
      this.currencyText.textContent = t('hud.currency', { amount: data.currency });
    }

    // Grenades
    const grenadeStr = t('hud.grenades', { count: data.grenadeCount });
    if (grenadeStr !== this.lastGrenadeText) {
      this.lastGrenadeText = grenadeStr;
      this.grenadeText.textContent = grenadeStr;
    }

    // Kill counter
    const killStr = t('hud.kills', { count: data.killCount });
    if (killStr !== this.lastKillText) {
      this.lastKillText = killStr;
      this.killText.textContent = killStr;
    }

    // Live stats (accuracy + damage dealt + kills/min)
    const accuracyPercent = data.shotsFired > 0
      ? Math.round((data.shotsHit / data.shotsFired) * 100)
      : 0;
    const accStr = t('hud.accuracy', { value: accuracyPercent });
    if (accStr !== this.lastAccuracyText) {
      this.lastAccuracyText = accStr;
      this.liveAccuracy.textContent = accStr;
    }
    const dmgValue = Math.floor(data.damageDealt);
    const dmgStr = t('hud.damageDealt', { value: dmgValue });
    if (dmgStr !== this.lastDamageText) {
      // Blink red when damage value increases
      if (dmgValue > this.lastDamageValue && this.lastDamageValue > 0) {
        this.liveDamage.classList.add('hud-stat-blink');
        setTimeout(() => { this.liveDamage.classList.remove('hud-stat-blink'); }, 300);
      }
      this.lastDamageValue = dmgValue;
      this.lastDamageText = dmgStr;
      this.liveDamage.textContent = dmgStr;
    }
    // Kills per minute
    const elapsedMs = data.gameStartTime > 0 ? Date.now() - data.gameStartTime : 0;
    let kpmStr: string;
    if (elapsedMs < 10_000) {
      kpmStr = t('hud.killsPerMin', { value: '---' });
    } else {
      const kpm = (data.killCount / (elapsedMs / 60_000)).toFixed(1);
      kpmStr = t('hud.killsPerMin', { value: kpm });
    }
    if (kpmStr !== this.lastKillsPerMinText) {
      this.lastKillsPerMinText = kpmStr;
      this.liveKillsPerMin.textContent = kpmStr;
    }

    // Prep phase: show "Ready" button + shop hint + countdown bar + low-ammo warning
    const waveState = data.waveState ?? '';
    const showPrepUI = waveState === 'PREP' && data.waveNumber > 1;
    if (showPrepUI) {
      // Show prep info text (wave prep phase indicator)
      const prepStr = t('hud.prepPhase');
      if (prepStr !== this.lastPrepCountdown) {
        this.lastPrepCountdown = prepStr;
        this.prepCountdown.textContent = prepStr;
      }
      this.prepCountdown.style.display = '';
      this.prepCountdown.classList.remove('hud-prep-urgent');

      // Show "Ready" button
      this.readyPrompt.style.display = '';

      // Countdown bar at top of screen
      const prepMs = data.prepTimerMs ?? 0;
      const prepTotal = 15_000; // default prep duration
      const barPercent = Math.max(0, Math.min(100, (prepMs / prepTotal) * 100));
      this.prepBar.style.display = '';
      this.prepBarFill.style.width = String(barPercent) + '%';

      // Show persistent shop hint with pulse
      if (!this.lastShopHintVisible) {
        this.lastShopHintVisible = true;
        this.shopHint.style.display = '';
      }
      // First wave 1 tip
      if (data.waveNumber === 2) {
        this.shopHint.textContent = t('hud.firstTip') + '\n' + t('hud.shopHint');
      } else {
        this.shopHint.textContent = t('hud.shopHint');
      }

      // Low ammo warning (less than 1 full magazine in reserve, non-melee only)
      const isMeleeWeapon = data.magazineSize === 0 && data.reserveAmmo === 0;
      if (!isMeleeWeapon && data.reserveAmmo < data.magazineSize) {
        this.lowAmmoEl.style.display = '';
        this.lowAmmoEl.textContent = t('hud.lowAmmo');
      } else {
        this.lowAmmoEl.style.display = 'none';
      }
    } else {
      if (this.lastPrepCountdown !== '') {
        this.lastPrepCountdown = '';
        this.prepCountdown.style.display = 'none';
        this.prepCountdown.classList.remove('hud-prep-urgent');
      }
      this.readyPrompt.style.display = 'none';
      this.prepBar.style.display = 'none';
      this.lowAmmoEl.style.display = 'none';
      if (this.lastShopHintVisible) {
        this.lastShopHintVisible = false;
        this.shopHint.style.display = 'none';
      }
    }

    // ── Multi-player team HP panel ──
    const remotes = data.remotePlayers ?? [];
    if (remotes.length !== this.lastRemotePlayerCount) {
      this.lastRemotePlayerCount = remotes.length;
      this.teamPanel.style.display = remotes.length > 0 ? '' : 'none';
    }

    // ── Boss HP bar ──
    const bossName = data.bossName ?? '';
    const bossHp = data.bossHp ?? 0;
    const bossMaxHp = data.bossMaxHp ?? 0;
    if (bossName && bossMaxHp > 0 && bossHp > 0) {
      this.bossBarFadeTimer = 0;
      this.bossBarContainer.classList.remove('hud-boss-bar-fadeout');
      this.bossBarContainer.style.display = '';

      // Update boss name
      if (bossName !== this.lastBossName) {
        this.lastBossName = bossName;
        this.bossNameText.textContent = bossName;
      }

      // Update boss HP fill
      const bossHpPercent = Math.max(0, bossHp / bossMaxHp);
      if (bossHpPercent !== this.lastBossHpPercent) {
        this.lastBossHpPercent = bossHpPercent;
        this.bossBarFill.style.transform = `scaleX(${String(bossHpPercent)})`;
        this.bossBarFill.style.backgroundColor = bossHpPercent > 0.3
          ? 'var(--hp-critical)'
          : 'var(--boss-hp-low, #8b0000)';
      }

      // Update boss enrage state (pulsing HP bar + name suffix)
      const enraged = data.bossEnraged ?? false;
      if (enraged !== this.lastBossEnraged) {
        this.lastBossEnraged = enraged;
        this.bossBarContainer.classList.toggle('hud-boss-enraged', enraged);
        this.bossNameText.textContent = enraged
          ? `${bossName} — ${t('boss.enraged')}`
          : bossName;
      }
    } else if (this.lastBossName !== '') {
      // Boss dead or gone — trigger fade-out
      if (this.bossBarFadeTimer === 0) {
        this.bossBarContainer.classList.add('hud-boss-bar-fadeout');
      }
      this.bossBarFadeTimer += data.deltaMs ?? 16;
      if (this.bossBarFadeTimer >= 2000) {
        this.bossBarContainer.style.display = 'none';
        this.bossBarContainer.classList.remove('hud-boss-bar-fadeout');
        this.lastBossName = '';
        this.lastBossHpPercent = -1;
        this.bossBarFadeTimer = 0;
        this.lastBossEnraged = false;
        this.bossBarContainer.classList.remove('hud-boss-enraged');
      }
    }

    // ── Campaign objective display ──
    const objective = data.campaignObjective;
    if (objective) {
      this.objectiveContainer.style.display = '';
      const objText = `${objective.label}: ${String(objective.current)}/${String(objective.target)}`;
      if (objText !== this.lastObjectiveText) {
        this.lastObjectiveText = objText;
        this.objectiveText.textContent = objText;
      }
      const objPercent = objective.target > 0
        ? Math.min(objective.current / objective.target, 1)
        : 0;
      if (objPercent !== this.lastObjectivePercent) {
        this.lastObjectivePercent = objPercent;
        this.objectiveBar.style.transform = `scaleX(${String(objPercent)})`;
      }
    } else if (this.lastObjectiveText !== '') {
      this.lastObjectiveText = '';
      this.lastObjectivePercent = -1;
      this.objectiveContainer.style.display = 'none';
    }

    // ── Seed code display ──
    const seedCode = data.seedCode ?? '';
    if (seedCode) {
      this.seedText.textContent = `${t('hud.seed')} ${seedCode}`;
      this.seedText.style.display = '';
    } else {
      this.seedText.style.display = 'none';
    }

    if (remotes.length > 0) {
      this.teamPanel.innerHTML = remotes.map((p) => {
        const pHpPercent = p.maxHp > 0 ? Math.max(0, p.currentHp / p.maxHp) : 0;
        const color = PLAYER_COLORS_CSS[p.colorIndex] ?? PLAYER_COLORS_CSS[0] ?? '#44cc44';
        const barColor = p.isDowned ? '#666' : hpColor(pHpPercent);
        const label = p.isDowned ? t('hud.downed') : String(Math.ceil(p.currentHp));

        return `
          <div class="hud-team-player${p.isDowned ? ' hud-team-downed' : ''}">
            <span class="hud-team-name" style="color:${color}">${escapeHtml(p.nickname)}</span>
            <div class="hud-team-hp-bg">
              <div class="hud-team-hp-fill" style="transform:scaleX(${String(pHpPercent)});background-color:${barColor}"></div>
            </div>
            <span class="hud-team-hp-value">${label}</span>
          </div>
        `;
      }).join('');
    }
  }

  private el(id: string): HTMLElement {
    const element = this.root.querySelector('#' + id);
    if (!element) {
      throw new Error('HUD element not found: ' + id);
    }
    return element as HTMLElement;
  }
}
