import { getSavedDifficulty, isNightmareUnlocked, type DifficultyLevel } from '@shared/config/difficulty';
import { PLAYER_COLORS_CSS } from '@shared/game/components/player-colors';
import { generateSeedCode } from '@shared/map/mulberry32';
import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from '@shared/network/protocol';

import { getColorUnlockRank, isColorUnlocked } from '../../game/progression/progression-store';
import { getBrightness } from '../../game/rendering/brightness';
import { getLocale, t  } from '../../i18n/translator';
import { getSavedGoreLevel } from '../../setup/create-effects';
import { medalBadgeSvg, medalLabelKey } from '../campaign/medal-badge';
import { escapeHtml } from '../escape-html';
import { logoSvg } from '../logo';

import { CLASS_ICONS, formatAccuracy, formatDuration, getColorblindLabelKey, getSavedColorblindMode, renderKillGraph } from './menu-types';
import type { GameOverStats } from './menu-types';
import { renderRankBadge } from './progression-views';

/** State needed by render functions that previously read from `this.*` on MenuManager. */
export interface MenuViewState {
  authUser: { username: string; role?: string } | null;
  hasMultiplayer: boolean;
  hasCampaign: boolean;
  hasLeaderboard: boolean;
  hasAchievements: boolean;
  hasChallenges: boolean;
  hasAuth: boolean;
  hasProfile: boolean;
  hasSaveScore: boolean;
}


/**
 * The live menu backdrop, or nothing.
 *
 * Emitted conditionally rather than hidden by CSS: an `autoplay` video still
 * downloads and decodes behind `display: none`, so a viewer who asked for less
 * motion would pay for a loop they never see. The still artwork underneath is
 * the poster, so leaving it out costs nothing visually.
 */
function menuSceneVideo(): string {
  // `matchMedia` is missing in jsdom and in any non-browser render path, and a
  // menu that throws is worse than a menu without a moving backdrop.
  const reduced = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return '';
  return `<video class="menu-scene-video" autoplay muted loop playsinline
                 preload="metadata" src="/videos/menu-loop.mp4"></video>`;
}

export function renderMainMenu(state: MenuViewState): string {
  const seed = generateSeedCode();
  const savedDifficulty = getSavedDifficulty();
  const nightmareUnlocked = isNightmareUnlocked();
  const levels: DifficultyLevel[] = ['easy', 'normal', 'hard', 'extreme'];
  const difficultyButtons = levels.map((lvl) => {
    const isActive = lvl === savedDifficulty;
    const activeStyle = isActive
      ? 'background: var(--accent-primary); color: var(--bg-base); font-weight: 600'
      : 'background: var(--bg-elevated); color: var(--text-secondary)';
    return `<button class="difficulty-btn px-3 py-1 rounded" data-difficulty="${lvl}"
                    style="${activeStyle}; border: 1px solid var(--border-default);
                           font-size: var(--text-caption); cursor: pointer;
                           transition: all 0.15s ease">${t(`difficulty.${lvl}`)}</button>`;
  }).join('');

  const nightmareActive = savedDifficulty === 'nightmare';
  const nightmareActiveStyle = nightmareActive
    ? 'background: var(--danger-muted); color: var(--danger-text); font-weight: 700; border-color: var(--danger-text)'
    : nightmareUnlocked
      ? 'background: var(--bg-elevated); color: var(--danger-primary); border-color: var(--danger-muted)'
      : 'background: var(--bg-elevated); color: var(--text-tertiary); cursor: not-allowed; opacity: 0.6; border-color: var(--border-subtle)';
  const nightmareBtn = nightmareUnlocked
    ? `<button class="difficulty-btn px-3 py-1 rounded" data-difficulty="nightmare"
               style="${nightmareActiveStyle}; border: 1px solid; font-size: var(--text-caption);
                      cursor: pointer; transition: all 0.15s ease"
               title="${t('difficulty.nightmare')}">💀 ${t('difficulty.nightmare')}</button>`
    : `<button class="difficulty-btn-locked px-3 py-1 rounded"
               style="${nightmareActiveStyle}; border: 1px solid; font-size: var(--text-caption);
                      transition: all 0.15s ease"
               title="${t('difficulty.nightmareHint')}" disabled aria-disabled="true">🔒 ${t('difficulty.nightmare')}</button>`;

  // Generate dust particles (20 positioned randomly)
  const dustParticles = Array.from({ length: 20 }, (_, i) => {
    const left = Math.round((i * 47 + 13) % 100);
    const delay = ((i * 1.7) % 12).toFixed(1);
    const duration = (8 + (i % 7) * 2).toFixed(0);
    return `<div class="menu-dust-particle" aria-hidden="true" style="left:${String(left)}%;animation-duration:${duration}s;animation-delay:${delay}s"></div>`;
  }).join('');

  return `
    <div class="menu-atmosphere" role="dialog" aria-label="${t('menu.title')}">
      <div class="menu-emergency-light" aria-hidden="true"></div>
      <div class="menu-fog-layer" aria-hidden="true"></div>
      <div class="menu-fog-layer-2" aria-hidden="true"></div>
      <div class="menu-fog-layer-3" aria-hidden="true"></div>
      <div class="menu-dust" aria-hidden="true">${dustParticles}</div>
      <div class="menu-flash" aria-hidden="true"></div>
      <div class="menu-ground-fog" aria-hidden="true"></div>
      <div class="menu-vignette-layer" aria-hidden="true"></div>

      <!-- Key-art scene backdrop (AI-generated, slow Ken-Burns drift).
           The video sits on top of the still and simply never appears if it
           cannot play — the still is the poster, so there is no empty frame
           and no second copy of the artwork to keep in sync. -->
      <div class="menu-scene" aria-hidden="true">
        <div class="menu-scene-art">${menuSceneVideo()}</div>
      </div>

      <div class="menu-content">
        <div class="menu-logo menu-entry-item" style="animation-delay:0.05s">
          ${logoSvg('56px', 'oklch(0.72 0.18 145)')}
        </div>
        <h1 class="menu-main-title menu-entry-item" style="animation-delay:0.1s">
          ${t('menu.title')}
        </h1>
        <p class="menu-entry-item" style="font-size: var(--text-body); color: var(--text-secondary); animation-delay:0.15s">
          ${t('menu.subtitle')}
        </p>
${renderRankBadge()}

        <!-- ═══ PLAY section ═══ -->
        <div class="menu-section menu-entry-item" style="animation-delay:0.2s">
          <button id="btn-start" class="menu-btn menu-btn-primary menu-btn-large">
            ${t('menu.startGame')}
          </button>
          <div class="menu-config-row">
            <div class="menu-config-item">
              <span class="menu-config-label">${t('seed.label')}</span>
              <div style="display:flex;align-items:center;gap:4px">
                <input id="input-seed" type="text"
                       aria-label="${t('seed.label')}"
                       class="px-2 py-1 rounded text-center"
                       style="width: 82px; background: var(--bg-elevated); color: var(--text-primary);
                              border: 1px solid var(--border-default); font-size: var(--text-caption);
                              font-family: monospace; letter-spacing: 0.1em; outline: none;
                              text-transform: uppercase"
                       maxlength="6"
                       placeholder="${t('seed.placeholder')}"
                       value="${seed}" />
                <button id="btn-seed-random" style="background: none; border: none; cursor: pointer;
                        color: var(--text-tertiary); font-size: var(--text-caption);
                        padding: 2px 4px; border-radius: var(--radius-sm)"
                        title="${t('seed.randomize')}"
                        aria-label="${t('seed.randomize')}">&#x21bb;</button>
              </div>
            </div>
            <div class="menu-config-item">
              <span class="menu-config-label">${t('difficulty.label')}</span>
              <div style="display:flex;gap:4px;flex-wrap:wrap">${difficultyButtons}${nightmareBtn}</div>
            </div>
          </div>
        </div>

        <!-- ═══ GAME MODES section ═══ -->
        <nav class="menu-section menu-entry-item" aria-label="Game modes" style="animation-delay:0.3s">
          <div class="menu-section-label" aria-hidden="true">// MODI</div>
          <div class="menu-modes-grid">
            <button id="btn-campaign" class="menu-btn menu-btn-ghost menu-btn-compact">
              ${t('menu.campaign')}
            </button>
            <button id="btn-multiplayer" class="menu-btn menu-btn-ghost menu-btn-compact">
              ${t('menu.multiplayer')}
            </button>
          </div>
        </nav>

        <!-- ═══ META section (Leaderboard, Achievements, etc.) ═══ -->
        <nav class="menu-section menu-entry-item" aria-label="Meta" style="animation-delay:0.35s">
          <div class="menu-meta-grid">
            <button id="btn-leaderboard" class="menu-btn menu-btn-ghost menu-btn-compact">
              ${t('menu.leaderboard')}
            </button>
            <button id="btn-achievements" class="menu-btn menu-btn-ghost menu-btn-compact">
              ${t('menu.achievements')}
            </button>
            <button id="btn-challenges" class="menu-btn menu-btn-ghost menu-btn-compact">
              ${t('menu.challenges')}
            </button>
            <button id="btn-tutorial" class="menu-btn menu-btn-ghost menu-btn-compact">
              ${t('tutorial.button')}
            </button>
          </div>
        </nav>

        <!-- ═══ SYSTEM section ═══ -->
        <div class="menu-section menu-entry-item" style="animation-delay:0.4s">
          <div class="menu-system-row">
            <button id="btn-settings" class="menu-btn menu-btn-ghost menu-btn-compact menu-btn-sm">
              ${t('menu.settings')}
            </button>
            ${renderAuthButton(state.authUser, state.hasProfile, state.hasAuth)}
          </div>
        </div>

        ${renderQuickStats()}
      </div>
    </div>
  `;
}

export function renderPauseMenu(authUser: { username: string; role?: string } | null): string {
  const isVfxOff = localStorage.getItem('zk-vfx-disabled') === 'true';
  const currentLocale = getLocale();
  const langLabel = currentLocale === 'de'
    ? t('settings.languageDe')
    : t('settings.languageEn');

  const masterVol = parseFloat(localStorage.getItem('zk-volume-master') ?? '0.7');
  const sliderStyle = 'width: 100%; accent-color: var(--accent-primary); cursor: pointer';

  return `
    <div class="flex items-center justify-center w-full h-full select-none" role="dialog" aria-label="${t('pause.title')}" style="background: var(--bg-overlay); backdrop-filter: var(--menu-backdrop)">
      <div class="pause-panel">
        <div class="pause-header-bar">
          <div class="pause-header-bar-dot" aria-hidden="true"></div>
          <span class="pause-title-text">${t('pause.title')}</span>
          <span class="pause-status-tag" aria-hidden="true">SYS.HALT</span>
        </div>
        <nav class="flex flex-col gap-3" aria-label="Pause menu">
          <button id="btn-resume" class="menu-btn menu-btn-primary">
            ${t('pause.resume')}
          </button>
          <button id="btn-toggle-lang" class="menu-btn menu-btn-ghost">
            ${t('settings.language')}: ${langLabel}
          </button>
          <div class="flex flex-col gap-1" style="padding: 0.25rem 1rem">
            <label for="pause-slider-master" style="color: var(--text-secondary); font-size: var(--text-caption)">
              ${t('settings.volumeMaster')}: <span id="pause-label-master">${String(Math.round(masterVol * 100))}%</span>
            </label>
            <input id="pause-slider-master" type="range" min="0" max="100" value="${String(Math.round(masterVol * 100))}" style="${sliderStyle}" aria-label="${t('settings.volumeMaster')}">
          </div>
          <button id="btn-toggle-vfx" class="menu-btn menu-btn-ghost">
            ${isVfxOff ? t('pause.enableVFX') : t('pause.disableVFX')}
          </button>
          ${authUser ? `
          <button id="btn-feedback" class="menu-btn menu-btn-ghost">
            ${t('feedback.button')}
          </button>` : ''}
          <button id="btn-quit" class="menu-btn menu-btn-ghost">
            ${t('pause.quit')}
          </button>
        </nav>
        <p style="font-size: var(--text-caption); color: var(--text-tertiary); margin-top: 1rem; text-align: center">
          ${t('pause.hint')}
        </p>
      </div>
    </div>
  `;
}

export function renderGameOver(stats: GameOverStats | undefined, opts: { isMultiplayer: boolean; hasSaveScore: boolean; hasReturnToLobby: boolean; hasRetryCampaign: boolean; hasCampaignSelect: boolean }): string {
  const wave = stats?.wave ?? 0;
  const kills = stats?.kills ?? 0;
  const accuracy = formatAccuracy(stats?.shotsFired ?? 0, stats?.shotsHit ?? 0);
  const damage = stats?.damageDealt ?? 0;
  const isMultiplayer = stats?.isMultiplayer ?? false;
  const campaignResult = stats?.campaignResult;
  const missionName = stats?.missionName ?? '';
  const campaignMastered = stats?.campaignMastered ?? false;

  // Campaign-specific title and color
  let title: string;
  let titleColor: string;
  if (campaignMastered) {
    title = t('campaign.mastered');
    titleColor = 'var(--currency-bright)';
  } else if (campaignResult === 'success') {
    title = t('campaign.missionComplete');
    titleColor = 'var(--accent-primary)';
  } else if (campaignResult === 'failure') {
    title = t('campaign.missionFailed');
    titleColor = 'var(--danger-text)';
  } else {
    title = t('gameOver.title');
    titleColor = 'var(--danger-text)';
  }

  // Mission name subtitle for campaign
  const masteredSubtitle = campaignMastered
    ? `<p style="font-size: var(--text-body); color: var(--currency-bright); letter-spacing: 0.1em; text-shadow: 0 0 12px var(--currency-glow)">${t('campaign.mastered.subtitle')}</p>`
    : '';
  const missionSubtitle = missionName && !campaignMastered
    ? `<p style="font-size: var(--text-body); color: var(--text-tertiary); letter-spacing: 0.1em">${escapeHtml(missionName)}</p>`
    : '';

  // Medal earned by this run — badge plus label, so the tier never rests on
  // colour alone (a bronze and a gold disc are hard to tell apart at 20 px for
  // anyone with a colour-vision deficiency).
  const medal = stats?.campaignMedal ?? null;
  const medalRow = medal
    ? `<p class="mission-report-medal">${medalBadgeSvg(medal, '22px')}<span>${t(medalLabelKey(medal))}</span></p>`
    : '';

  // Action buttons depend on mode
  let actionButtons: string;
  if (campaignResult) {
    // Campaign mode buttons: success → next mission (campaign select), failure → retry
    if (campaignMastered) {
      actionButtons = `
        <button id="btn-campaign-select" class="menu-btn menu-btn-primary">
          ${t('campaign.backToSelect')}
        </button>
        <button id="btn-go-menu" class="menu-btn menu-btn-ghost">
          ${t('gameOver.mainMenu')}
        </button>`;
    } else if (campaignResult === 'success') {
      // Success: primary = go to campaign select (next mission is now unlocked)
      actionButtons = `
        <button id="btn-campaign-select" class="menu-btn menu-btn-primary">
          ${t('campaign.nextMission')}
        </button>
        <button id="btn-retry-campaign" class="menu-btn menu-btn-ghost">
          ${t('gameOver.playAgain')}
        </button>
        <button id="btn-go-menu" class="menu-btn menu-btn-ghost">
          ${t('gameOver.mainMenu')}
        </button>`;
    } else {
      // Failure: primary = retry same mission
      actionButtons = `
        <button id="btn-retry-campaign" class="menu-btn menu-btn-primary">
          ${t('gameOver.playAgain')}
        </button>
        <button id="btn-campaign-select" class="menu-btn menu-btn-ghost">
          ${t('campaign.backToSelect')}
        </button>
        <button id="btn-go-menu" class="menu-btn menu-btn-ghost">
          ${t('gameOver.mainMenu')}
        </button>`;
    }
  } else if (isMultiplayer) {
    actionButtons = `
      <button id="btn-return-lobby" class="menu-btn menu-btn-primary">
        ${t('gameOver.returnToLobby')}
      </button>
      <button id="btn-go-menu" class="menu-btn menu-btn-ghost">
        ${t('gameOver.mainMenu')}
      </button>`;
  } else {
    actionButtons = `
      <button id="btn-play-again" class="menu-btn menu-btn-primary">
        ${t('gameOver.playAgain')}
      </button>
      <button id="btn-go-menu" class="menu-btn menu-btn-ghost">
        ${t('gameOver.mainMenu')}
      </button>
      ${stats?.seedCode ? `
        <button id="btn-same-map" class="menu-btn menu-btn-ghost">
          ${t('gameOver.sameMap')}
        </button>` : ''}`;
  }

  // Save score section (only for endless singleplayer)
  const savedNick = localStorage.getItem('zk-nickname') ?? '';
  const saveScoreSection = !isMultiplayer && !campaignResult && opts.hasSaveScore
    ? `<div class="flex gap-2 w-full mt-2" style="max-width: 320px">
          <input id="input-score-nick" type="text"
                 aria-label="${t('lobby.nickname')}"
                 class="flex-1 px-3 py-2 rounded"
                 style="background: var(--bg-elevated); color: var(--text-primary);
                        border: 1px solid var(--border-default); font-size: var(--text-caption);
                        outline: none"
                 placeholder="${t('lobby.nickname')}"
                 minlength="${String(NICKNAME_MIN_LENGTH)}"
                 maxlength="${String(NICKNAME_MAX_LENGTH)}"
                 value="${escapeHtml(savedNick)}" />
          <button id="btn-save-score" class="menu-btn menu-btn-ghost" style="white-space: nowrap">
            ${t('gameOver.saveScore')}
          </button>
        </div>
        <p id="save-score-status" style="font-size: var(--text-caption); color: var(--text-tertiary); min-height: 1.2em"></p>`
    : '';

  const isSuccess = campaignResult === 'success' || campaignMastered;
  const panelClass = `mission-report-panel${isSuccess ? ' mission-success' : ''}`;
  const categoryLabel = campaignResult
    ? (isSuccess ? t('gameOver.category.missionSuccess') : t('gameOver.category.missionFailed'))
    : t('gameOver.category.afterAction');

  return `
    <div class="flex items-center justify-center w-full h-full select-none" role="dialog" aria-label="${title}" style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
      <div class="${panelClass}">
        <div class="mission-report-header">
          <span class="mission-report-category">${categoryLabel}</span>
          <h2 class="mission-report-title" style="color: ${titleColor}${campaignMastered ? '; text-shadow: 0 0 20px var(--currency-glow), 0 0 40px var(--currency-glow)' : ''}">
            ${title}
          </h2>
          ${masteredSubtitle}
          ${missionSubtitle}
          ${medalRow}
          <div class="mission-report-divider" style="color: ${titleColor}"></div>
        </div>
        <div class="mission-report-stats">
          <div class="mission-stat-row">
            <span class="mission-stat-label">${t('gameOver.wave')}</span>
            <span class="mission-stat-value">${String(wave)}</span>
          </div>
          <div class="mission-stat-row">
            <span class="mission-stat-label">${t('gameOver.kills')}</span>
            <span class="mission-stat-value">${String(kills)}</span>
          </div>
          <div class="mission-stat-row">
            <span class="mission-stat-label">${t('gameOver.accuracy')}</span>
            <span class="mission-stat-value">${accuracy}</span>
          </div>
          <div class="mission-stat-row">
            <span class="mission-stat-label">${t('gameOver.damage')}</span>
            <span class="mission-stat-value">${String(damage)}</span>
          </div>
          ${stats?.durationMs !== undefined ? `<div class="mission-stat-row">
            <span class="mission-stat-label">${t('gameOver.time')}</span>
            <span class="mission-stat-value">${formatDuration(stats.durationMs)}</span>
          </div>` : ''}
          ${stats?.classId ? `<div class="mission-stat-row">
            <span class="mission-stat-label">${t('gameOver.class')}</span>
            <span class="mission-stat-value">${CLASS_ICONS[stats.classId] ?? ''} ${escapeHtml(t('class.' + stats.classId))}</span>
          </div>` : ''}
        </div>
        ${stats?.killsPerWave && stats.killsPerWave.length > 1 ? renderKillGraph(stats.killsPerWave) : ''}
        ${stats?.seedCode ? `<div class="flex items-center gap-2" style="font-size: var(--text-caption); color: var(--text-tertiary); margin-bottom: 1rem">
          <span>${t('gameOver.seed')} ${escapeHtml(stats.seedCode)}</span>
          <button id="btn-copy-seed" class="menu-btn menu-btn-ghost" style="padding: 2px 8px; font-size: var(--text-caption)" aria-label="${t('gameOver.copySeed')}">${t('gameOver.copySeed')}</button>
        </div>` : ''}
        <div id="gameover-progression" aria-live="polite"></div>
        ${saveScoreSection}
        <div class="flex flex-col gap-3 mt-2 items-center">
          ${actionButtons}
        </div>
      </div>
    </div>
  `;
}

export function renderQuickStats(): string {
  const lastGameRaw = localStorage.getItem('zk-last-game');
  if (!lastGameRaw) return ''; // New player — no stats yet

  let lastGame: { wave: number; kills: number; seed: string };
  try {
    lastGame = JSON.parse(lastGameRaw) as { wave: number; kills: number; seed: string };
  } catch {
    return '';
  }

  const bestWave = parseInt(localStorage.getItem('zk-best-wave') ?? '0', 10);
  const totalKills = parseInt(localStorage.getItem('zk-total-kills') ?? '0', 10);
  const totalTimeMs = parseInt(localStorage.getItem('zk-total-time') ?? '0', 10);

  // Format time as Xh Ym or Ym Zs
  const totalSec = Math.floor(totalTimeMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const timeStr = hours > 0
    ? `${String(hours)}h ${String(mins)}m`
    : `${String(mins)}m ${String(totalSec % 60)}s`;

  return `
    <div class="menu-quick-stats">
      <div class="menu-quick-stats-title">${t('stats.lastGame')}</div>
      <div class="menu-quick-stats-row">
        <span>${t('stats.wave', { wave: String(lastGame.wave) })}, ${t('stats.kills', { kills: String(lastGame.kills) })}</span>
        ${lastGame.seed ? `<button class="menu-quick-stats-seed" data-seed="${escapeHtml(lastGame.seed)}" title="${t('stats.copySeed')}">${t('stats.seed', { seed: escapeHtml(lastGame.seed) })}</button>` : ''}
      </div>
      <div class="menu-quick-stats-totals">
        <span>${t('stats.bestWave')}: ${String(bestWave)}</span>
        <span>${t('stats.totalKills')}: ${String(totalKills)}</span>
        <span>${t('stats.totalTime')}: ${timeStr}</span>
      </div>
    </div>
  `;
}

export function renderAuthButton(authUser: { username: string; role?: string } | null, hasProfile: boolean, hasAuth: boolean): string {
  if (authUser) {
    const profileBtn = hasProfile
      ? `<button id="btn-my-profile" class="menu-btn menu-btn-ghost menu-btn-compact"
                 aria-label="${escapeHtml(t('profile.myProfile'))}">
           ${escapeHtml(t('profile.myProfile'))}
         </button>`
      : `<span style="font-size: var(--text-caption); color: var(--text-tertiary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 120px">
           ${escapeHtml(t('auth.account', { name: authUser.username }))}
         </span>`;
    return profileBtn;
  }
  if (hasAuth) {
    return `<button id="btn-auth" class="menu-btn menu-btn-ghost menu-btn-compact">${t('auth.login')}</button>`;
  }
  return '';
}

export function renderSettings(authUser: { username: string; role?: string } | null): string {
  const isVfxOff = localStorage.getItem('zk-vfx-disabled') === 'true';
  const goreLevel = getSavedGoreLevel();
  const goreLabelKey = goreLevel === 2 ? 'settings.goreBrutal' : goreLevel === 1 ? 'settings.goreLight' : 'settings.goreOff';
  const currentLocale = getLocale();
  const langLabel = currentLocale === 'de'
    ? t('settings.languageDe')
    : t('settings.languageEn');

  const masterVol = parseFloat(localStorage.getItem('zk-volume-master') ?? '0.7');
  const sfxVol = parseFloat(localStorage.getItem('zk-volume-sfx') ?? '1');
  const musicVol = parseFloat(localStorage.getItem('zk-volume-music') ?? '1');

  const sliderStyle = 'width: 100%; accent-color: var(--accent-primary); cursor: pointer';

  return `
    <div class="flex items-center justify-center w-full h-full" role="dialog" aria-label="${t('menu.settings')}" style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
      <div class="flex flex-col items-center gap-6 select-none settings-scroll" style="max-height: 90vh; overflow-y: auto; padding: 1rem">
        <h2 class="font-semibold" style="font-size: var(--text-heading); color: var(--text-primary)">
          ${t('menu.settings')}
        </h2>
        <div class="flex flex-col gap-3" style="min-width: 260px">
          <button id="btn-settings-lang" class="menu-btn menu-btn-ghost">
            ${t('settings.language')}: ${langLabel}
          </button>
          <div class="flex flex-col gap-2 py-2" style="padding: 0.5rem 1rem">
            <label for="slider-master" style="color: var(--text-secondary); font-size: var(--text-caption)">
              ${t('settings.volumeMaster')}: <span id="label-master">${String(Math.round(masterVol * 100))}%</span>
            </label>
            <input id="slider-master" type="range" min="0" max="100" value="${String(Math.round(masterVol * 100))}" style="${sliderStyle}" aria-label="${t('settings.volumeMaster')}">
          </div>
          <div class="flex flex-col gap-2" style="padding: 0 1rem">
            <label for="slider-sfx" style="color: var(--text-secondary); font-size: var(--text-caption)">
              ${t('settings.volumeSfx')}: <span id="label-sfx">${String(Math.round(sfxVol * 100))}%</span>
            </label>
            <input id="slider-sfx" type="range" min="0" max="100" value="${String(Math.round(sfxVol * 100))}" style="${sliderStyle}" aria-label="${t('settings.volumeSfx')}">
          </div>
          <div class="flex flex-col gap-2" style="padding: 0 1rem 0.5rem">
            <label for="slider-music" style="color: var(--text-secondary); font-size: var(--text-caption)">
              ${t('settings.volumeMusic')}: <span id="label-music">${String(Math.round(musicVol * 100))}%</span>
            </label>
            <input id="slider-music" type="range" min="0" max="100" value="${String(Math.round(musicVol * 100))}" style="${sliderStyle}" aria-label="${t('settings.volumeMusic')}">
          </div>
          <div class="flex flex-col gap-2" style="padding: 0 1rem 0.5rem">
            <label for="slider-brightness" style="color: var(--text-secondary); font-size: var(--text-caption)">
              ${t('settings.brightness')}: <span id="label-brightness">${String(Math.round(getBrightness() * 100))}%</span>
            </label>
            <input id="slider-brightness" type="range" min="0" max="100" value="${String(Math.round(getBrightness() * 100))}" style="${sliderStyle}" aria-label="${t('settings.brightness')}">
          </div>
          <button id="btn-settings-vfx" class="menu-btn menu-btn-ghost">
            ${isVfxOff ? t('pause.enableVFX') : t('pause.disableVFX')}
          </button>
          <button id="btn-settings-colorblind" class="menu-btn menu-btn-ghost">
            ${t(getColorblindLabelKey(getSavedColorblindMode()))}
          </button>
          <button id="btn-settings-gore" class="menu-btn menu-btn-ghost">
            ${t(goreLabelKey)}
          </button>
          <button id="btn-settings-boss-cinematics" class="menu-btn menu-btn-ghost">
            ${localStorage.getItem('zk-boss-cinematics') === 'false' ? t('settings.bossCinematicsOff') : t('settings.bossCinematicsOn')}
          </button>
          <button id="btn-settings-tutorial" class="menu-btn menu-btn-ghost">
            ${t('tutorial.button')}
          </button>
          <button id="btn-settings-controls" class="menu-btn menu-btn-ghost">
            ${t('controls.button')}
          </button>
          <div class="flex flex-col items-center gap-2 py-2">
            <span style="color: var(--text-secondary); font-size: var(--text-caption)">
              ${t('settings.playerColor')}
            </span>
            <div class="flex gap-2 justify-center flex-wrap">
              ${renderColorSwatches()}
            </div>
          </div>
          ${authUser && authUser.role === 'admin' ? `
            <a id="btn-settings-admin" href="/admin" class="menu-btn menu-btn-ghost" style="text-decoration: none; text-align: center">Admin Dashboard</a>
          ` : ''}
          ${authUser ? `
            <button id="btn-settings-logout" class="menu-btn menu-btn-ghost">${t('auth.logout')}</button>
            <button id="btn-settings-delete-account" class="menu-btn menu-btn-danger" style="font-size: 0.75rem; opacity: 0.7">${t('settings.deleteAccount')}</button>
          ` : ''}
          <button id="btn-settings-back" class="menu-btn menu-btn-primary">
            ${t('lobby.back')}
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderControls(): string {
  const bindings: [string, string][] = [
    ['WASD', t('controls.move')],
    ['Mouse', t('controls.aim')],
    ['R', t('controls.reload')],
    ['G', t('controls.grenade')],
    ['E', t('controls.interact')],
    ['B', t('controls.shop')],
    ['1-4', t('controls.weapons')],
    ['ESC', t('controls.pause')],
  ];

  const rows = bindings.map(
    (binding) =>
      `<tr>
        <td class="px-4 py-2 font-mono font-semibold" style="color: var(--accent-primary)">${binding[0]}</td>
        <td class="px-4 py-2" style="color: var(--text-secondary)">${binding[1]}</td>
      </tr>`,
  ).join('');

  return `
    <div class="flex items-center justify-center w-full h-full" role="dialog" aria-label="${t('controls.title')}" style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
      <div class="flex flex-col items-center gap-6 select-none">
        <h2 class="font-semibold" style="font-size: var(--text-heading); color: var(--text-primary)">
          ${t('controls.title')}
        </h2>
        <table style="border-collapse: collapse">
          <tbody>${rows}</tbody>
        </table>
        <button id="btn-controls-back" class="menu-btn menu-btn-primary">
          ${t('lobby.back')}
        </button>
      </div>
    </div>
  `;
}

export function renderTutorial(): string {
  const sections: [string, string][] = [
    [t('tutorial.objective'), '🎯'],
    [t('tutorial.economy'), '💰'],
    [t('tutorial.weapons'), '🔫'],
    [t('tutorial.zombies'), '🧟'],
    [t('tutorial.bosses'), '💀'],
    [t('tutorial.tips'), '💡'],
  ];

  const rows = sections.map(
    ([text, icon]) =>
      `<div class="flex gap-3 items-start" style="max-width: 480px">
        <span style="font-size: var(--text-body); flex-shrink: 0; width: 1.5em; text-align: center">${icon}</span>
        <p style="color: var(--text-secondary); font-size: var(--text-caption); line-height: 1.5">${text}</p>
      </div>`,
  ).join('');

  return `
    <div class="flex items-center justify-center w-full h-full" role="dialog" aria-label="${t('tutorial.title')}" style="background: var(--bg-overlay-heavy); backdrop-filter: var(--menu-backdrop)">
      <div class="flex flex-col items-center gap-6 select-none">
        <h2 class="font-semibold" style="font-size: var(--text-heading); color: var(--text-primary)">
          ${t('tutorial.title')}
        </h2>
        <div class="flex flex-col gap-4">
          ${rows}
        </div>
        <button id="btn-tutorial-back" class="menu-btn menu-btn-primary">
          ${t('lobby.back')}
        </button>
      </div>
    </div>
  `;
}

export function renderColorSwatches(): string {
  const saved = parseInt(localStorage.getItem('zk-playerColor') ?? '0', 10);
  const selected = isNaN(saved) ? 0 : saved;
  return PLAYER_COLORS_CSS.map((css, i) => {
    const locked = !isColorUnlocked(i);
    const border = i === selected ? '2px solid white' : '2px solid transparent';
    const size = i === selected ? '28px' : '24px';
    if (locked) {
      const gateRank = getColorUnlockRank(i);
      const tooltip = t('prestige.locked', { rank: gateRank ? t(`rank.${gateRank.id}`) : '' });
      return `<span class="settings-color-swatch" data-color-index="${String(i)}" data-locked="true"
                  role="img" aria-label="${tooltip}" title="${tooltip}"
                  style="display:inline-block; position:relative; width:${size}; height:${size}; border-radius:50%;
                         background:${css}; border:2px solid transparent; cursor:not-allowed;
                         opacity:0.35; filter:grayscale(0.6); transition: all 0.15s ease">
                  <span aria-hidden="true" style="position:absolute; inset:0; display:flex;
                        align-items:center; justify-content:center; font-size:11px">&#128274;</span>
                </span>`;
    }
    return `<span class="settings-color-swatch" data-color-index="${String(i)}"
                  style="display:inline-block; width:${size}; height:${size}; border-radius:50%;
                         background:${css}; border:${border}; cursor:pointer;
                         transition: all 0.15s ease"></span>`;
  }).join('');
}
