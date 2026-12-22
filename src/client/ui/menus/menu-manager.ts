import type { DifficultyLevel } from '@shared/config/difficulty';
import { generateSeedCode } from '@shared/map/mulberry32';
import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from '@shared/network/protocol';
import type { GameState } from '@shared/types/game-state';

import { setBrightness } from '../../game/rendering/brightness';
import { switchLocale } from '../../i18n/locales';
import { getLocale, type Locale } from '../../i18n/translator';
import { t } from '../../i18n/translator';
import { getSavedGoreLevel, type GoreLevel } from '../../setup/create-effects';

import { applyColorblindMode, cycleColorblindMode, getColorblindLabelKey, getSavedColorblindMode } from './menu-types';
import type { GameOverStats, MenuCallbacks } from './menu-types';
import { renderControls, renderGameOver, renderMainMenu, renderPauseMenu, renderSettings, renderTutorial } from './menu-views';
import type { MenuViewState } from './menu-views';

// Re-export for backwards compatibility (external consumers import from menu-manager)
export type { GameOverStats, MenuCallbacks } from './menu-types';
export { formatAccuracy } from './menu-types';

/**
 * Manages HTML menu overlays for Main Menu, Pause, and Game Over screens.
 * Renders into `#menu-overlay` div. Uses Tailwind + design tokens for styling.
 *
 * @see STORY-7.1, STORY-7.2
 */
export class MenuManager {
  private readonly root: HTMLElement;
  private settingsOpen = false;
  private controlsOpen = false;
  private tutorialOpen = false;
  private tutorialFromSettings = false;
  private authUser: { username: string; role?: string } | null = null;
  private currentView: GameState | null = null;
  private readonly onStart: () => void;
  private readonly onMultiplayer: (() => void) | null;
  private readonly onLeaderboard: (() => void) | null;
  private readonly onChallenges: (() => void) | null;
  private readonly onAchievements: (() => void) | null;
  private readonly onResume: () => void;
  private readonly onQuit: () => void;
  private readonly onToggleMute: ((muted: boolean) => void) | null;
  private readonly onVolumeChange: ((channel: 'master' | 'sfx' | 'music', volume: number) => void) | null;
  private readonly onToggleVFX: ((disabled: boolean) => void) | null;
  private readonly onGoreChange: ((level: GoreLevel) => void) | null;
  private readonly onReturnToLobby: (() => void) | null;
  private readonly onSaveScore: ((nickname: string) => Promise<boolean>) | null;
  private readonly onLanguageChange: ((locale: Locale) => void) | null;
  private readonly onSeedChange: ((seed: string) => void) | null;
  private readonly onDifficultyChange: ((level: DifficultyLevel) => void) | null;
  private readonly onCampaign: (() => void) | null;
  private readonly onCampaignSelect: (() => void) | null;
  private readonly onRetryCampaign: (() => void) | null;
  private readonly onProfile: (() => void) | null;
  private readonly onAuth: (() => void) | null;
  private readonly onLogout: (() => void) | null;
  private readonly onDeleteAccount: (() => void) | null;
  private readonly onFeedback: (() => void) | null;

  constructor(container: HTMLElement, callbacks: MenuCallbacks) {
    this.root = container;
    const { game, navigation, settings, auth, score, feedback } = callbacks;
    this.onStart = game.onStart;
    this.onResume = game.onResume;
    this.onQuit = game.onQuit;
    this.onMultiplayer = navigation?.onMultiplayer ?? null;
    this.onLeaderboard = navigation?.onLeaderboard ?? null;
    this.onChallenges = navigation?.onChallenges ?? null;
    this.onAchievements = navigation?.onAchievements ?? null;
    this.onCampaign = navigation?.onCampaign ?? null;
    this.onCampaignSelect = navigation?.onCampaignSelect ?? null;
    this.onRetryCampaign = navigation?.onRetryCampaign ?? null;
    this.onReturnToLobby = navigation?.onReturnToLobby ?? null;
    this.onProfile = navigation?.onProfile ?? null;
    this.onToggleMute = settings?.onToggleMute ?? null;
    this.onVolumeChange = settings?.onVolumeChange ?? null;
    this.onToggleVFX = settings?.onToggleVFX ?? null;
    this.onGoreChange = settings?.onGoreChange ?? null;
    this.onLanguageChange = settings?.onLanguageChange ?? null;
    this.onSeedChange = settings?.onSeedChange ?? null;
    this.onDifficultyChange = settings?.onDifficultyChange ?? null;
    this.onAuth = auth?.onAuth ?? null;
    this.onLogout = auth?.onLogout ?? null;
    this.onDeleteAccount = auth?.onDeleteAccount ?? null;
    this.onSaveScore = score?.onSaveScore ?? null;
    this.onFeedback = feedback?.onFeedback ?? null;
  }

  /** Update the authenticated user state. Re-renders the main menu if currently visible. */
  setAuthUser(user: { username: string; role?: string } | null): void {
    this.authUser = user;
    if (this.currentView === 'MAIN_MENU') {
      this.show('MAIN_MENU');
    }
  }

  /** Whether the Settings overlay is currently visible. */
  get isSettingsVisible(): boolean {
    return this.settingsOpen;
  }

  /** Whether the Controls overlay is currently visible. */
  get isControlsVisible(): boolean {
    return this.controlsOpen;
  }

  /** Whether the Tutorial overlay is currently visible. */
  get isTutorialVisible(): boolean {
    return this.tutorialOpen;
  }

  private getViewState(): MenuViewState {
    return {
      authUser: this.authUser,
      hasMultiplayer: this.onMultiplayer !== null,
      hasCampaign: this.onCampaign !== null,
      hasLeaderboard: this.onLeaderboard !== null,
      hasAchievements: this.onAchievements !== null,
      hasChallenges: this.onChallenges !== null,
      hasAuth: this.onAuth !== null,
      hasProfile: this.onProfile !== null,
      hasSaveScore: this.onSaveScore !== null,
    };
  }

  /** Update the menu overlay to match the current game state. */
  show(state: GameState, stats?: GameOverStats): void {
    this.settingsOpen = false;
    this.controlsOpen = false;
    this.tutorialOpen = false;
    this.currentView = state;
    switch (state) {
      case 'MAIN_MENU':
        this.root.innerHTML = renderMainMenu(this.getViewState());
        this.root.style.display = '';
        this.bindMainMenu();
        break;
      case 'PAUSED':
        this.root.innerHTML = renderPauseMenu(this.authUser);
        this.root.style.display = '';
        this.bindPauseMenu();
        break;
      case 'GAME_OVER':
        this.root.innerHTML = renderGameOver(stats, {
          isMultiplayer: stats?.isMultiplayer ?? false,
          hasSaveScore: this.onSaveScore !== null,
          hasReturnToLobby: this.onReturnToLobby !== null,
          hasRetryCampaign: this.onRetryCampaign !== null,
          hasCampaignSelect: this.onCampaignSelect !== null,
        });
        this.root.style.display = '';
        this.bindGameOver(stats);
        break;
      case 'IN_GAME':
        this.root.innerHTML = '';
        this.root.style.display = 'none';
        break;
    }
  }

  /** Show the Settings overlay (replaces current menu content). */
  showSettings(): void {
    this.settingsOpen = true;
    this.controlsOpen = false;
    this.root.innerHTML = renderSettings(this.authUser);
    this.root.style.display = '';
    this.bindSettings();
  }

  /** Show the Controls overlay (replaces current menu content). */
  showControls(): void {
    this.controlsOpen = true;
    this.settingsOpen = false;
    this.root.innerHTML = renderControls();
    this.root.style.display = '';
    this.bindControls();
  }

  /** Show the Tutorial overlay (replaces current menu content). */
  showTutorial(fromSettings = false): void {
    this.tutorialOpen = true;
    this.tutorialFromSettings = fromSettings;
    this.settingsOpen = false;
    this.controlsOpen = false;
    this.root.innerHTML = renderTutorial();
    this.root.style.display = '';
    this.bindTutorial();
  }

  /** Close tutorial and return to the originating view. */
  closeTutorial(): void {
    this.tutorialOpen = false;
    if (this.tutorialFromSettings) {
      this.showSettings();
    } else {
      this.show('MAIN_MENU');
    }
  }

  private bindMainMenu(): void {
    const seedInput = this.root.querySelector<HTMLInputElement>('#input-seed');

    this.root.querySelector('#btn-start')?.addEventListener('click', () => {
      // Read seed from input before starting the game
      if (seedInput && seedInput.value.trim()) {
        this.onSeedChange?.(seedInput.value.trim().toUpperCase());
      }
      this.onStart();
    });

    // Randomize seed button
    this.root.querySelector('#btn-seed-random')?.addEventListener('click', () => {
      if (seedInput) {
        seedInput.value = generateSeedCode();
      }
    });

    // Difficulty buttons
    this.root.querySelectorAll('.difficulty-btn').forEach((el) => {
      el.addEventListener('click', () => {
        const level = (el as HTMLElement).dataset.difficulty as DifficultyLevel | undefined;
        if (level) {
          localStorage.setItem('zk-difficulty', level);
          this.onDifficultyChange?.(level);
          // Re-render to update active state
          this.show('MAIN_MENU');
        }
      });
    });

    if (this.onCampaign) {
      this.root.querySelector('#btn-campaign')?.addEventListener('click', this.onCampaign);
    }
    if (this.onMultiplayer) {
      this.root.querySelector('#btn-multiplayer')?.addEventListener('click', this.onMultiplayer);
    }
    if (this.onLeaderboard) {
      this.root.querySelector('#btn-leaderboard')?.addEventListener('click', this.onLeaderboard);
    }
    if (this.onAchievements) {
      this.root.querySelector('#btn-achievements')?.addEventListener('click', this.onAchievements);
    }
    if (this.onChallenges) {
      this.root.querySelector('#btn-challenges')?.addEventListener('click', this.onChallenges);
    }
    this.root.querySelector('#btn-tutorial')?.addEventListener('click', () => {
      this.showTutorial();
    });
    this.root.querySelector('#btn-settings')?.addEventListener('click', () => {
      this.showSettings();
    });
    if (this.onAuth) {
      this.root.querySelector('#btn-auth')?.addEventListener('click', this.onAuth);
    }
    if (this.onProfile) {
      this.root.querySelector('#btn-my-profile')?.addEventListener('click', this.onProfile);
    }

    // Quick-stats seed click → copy to seed input
    const seedBtn = this.root.querySelector<HTMLButtonElement>('.menu-quick-stats-seed');
    if (seedBtn && seedInput) {
      seedBtn.addEventListener('click', () => {
        const seed = seedBtn.dataset.seed ?? '';
        if (seed) {
          seedInput.value = seed;
          seedBtn.textContent = '\u2714';
          setTimeout(() => {
            seedBtn.textContent = t('stats.seed', { seed });
          }, 1500);
        }
      });
    }

    this.focusFirst();
  }

  private bindSettings(): void {
    this.root.querySelector('#btn-settings-back')?.addEventListener('click', () => {
      this.show('MAIN_MENU');
    });

    this.root.querySelector('#btn-settings-tutorial')?.addEventListener('click', () => {
      this.showTutorial(true);
    });
    this.root.querySelector('#btn-settings-controls')?.addEventListener('click', () => {
      this.showControls();
    });

    const langBtn = this.root.querySelector<HTMLButtonElement>('#btn-settings-lang');
    langBtn?.addEventListener('click', () => {
      const current = getLocale();
      const next: Locale = current === 'en' ? 'de' : 'en';
      // The other locale is a lazy chunk — re-render only once it is there,
      // otherwise every string would fall back to its raw key (#599).
      void switchLocale(next).then(() => {
        this.onLanguageChange?.(next);
        this.showSettings();
      });
    });

    // Volume sliders
    const masterSlider = this.root.querySelector<HTMLInputElement>('#slider-master');
    const sfxSlider = this.root.querySelector<HTMLInputElement>('#slider-sfx');
    const musicSlider = this.root.querySelector<HTMLInputElement>('#slider-music');
    const masterLabel = this.root.querySelector<HTMLElement>('#label-master');
    const sfxLabel = this.root.querySelector<HTMLElement>('#label-sfx');
    const musicLabel = this.root.querySelector<HTMLElement>('#label-music');

    masterSlider?.addEventListener('input', () => {
      const val = parseInt(masterSlider.value, 10) / 100;
      if (masterLabel) masterLabel.textContent = `${masterSlider.value}%`;
      this.onVolumeChange?.('master', val);
    });
    sfxSlider?.addEventListener('input', () => {
      const val = parseInt(sfxSlider.value, 10) / 100;
      if (sfxLabel) sfxLabel.textContent = `${sfxSlider.value}%`;
      this.onVolumeChange?.('sfx', val);
    });
    musicSlider?.addEventListener('input', () => {
      const val = parseInt(musicSlider.value, 10) / 100;
      if (musicLabel) musicLabel.textContent = `${musicSlider.value}%`;
      this.onVolumeChange?.('music', val);
    });

    // Brightness slider (applies + persists directly, like colorblind mode)
    const brightnessSlider = this.root.querySelector<HTMLInputElement>('#slider-brightness');
    const brightnessLabel = this.root.querySelector<HTMLElement>('#label-brightness');
    brightnessSlider?.addEventListener('input', () => {
      const val = parseInt(brightnessSlider.value, 10) / 100;
      if (brightnessLabel) brightnessLabel.textContent = `${brightnessSlider.value}%`;
      setBrightness(val);
    });

    const vfxBtn = this.root.querySelector<HTMLButtonElement>('#btn-settings-vfx');
    vfxBtn?.addEventListener('click', () => {
      const isVfxOff = localStorage.getItem('zk-vfx-disabled') === 'true';
      const newDisabled = !isVfxOff;
      localStorage.setItem('zk-vfx-disabled', String(newDisabled));
      vfxBtn.textContent = newDisabled ? t('pause.enableVFX') : t('pause.disableVFX');
      this.onToggleVFX?.(newDisabled);
    });

    const colorblindBtn = this.root.querySelector<HTMLButtonElement>('#btn-settings-colorblind');
    colorblindBtn?.addEventListener('click', () => {
      const current = getSavedColorblindMode();
      const next = cycleColorblindMode(current);
      applyColorblindMode(next);
      colorblindBtn.textContent = t(getColorblindLabelKey(next));
    });

    const goreBtn = this.root.querySelector<HTMLButtonElement>('#btn-settings-gore');
    goreBtn?.addEventListener('click', () => {
      const current = getSavedGoreLevel();
      const next: GoreLevel = current === 0 ? 1 : current === 1 ? 2 : 0;
      localStorage.setItem('zk-gore-level', String(next));
      const labelKey = next === 2 ? 'settings.goreBrutal' : next === 1 ? 'settings.goreLight' : 'settings.goreOff';
      goreBtn.textContent = t(labelKey);
      this.onGoreChange?.(next);
    });

    const cinematicsBtn = this.root.querySelector<HTMLButtonElement>('#btn-settings-boss-cinematics');
    cinematicsBtn?.addEventListener('click', () => {
      const isOff = localStorage.getItem('zk-boss-cinematics') === 'false';
      localStorage.setItem('zk-boss-cinematics', String(isOff)); // toggle: off → 'true', on → 'false'
      cinematicsBtn.textContent = isOff ? t('settings.bossCinematicsOn') : t('settings.bossCinematicsOff');
    });

    if (this.onLogout) {
      this.root.querySelector('#btn-settings-logout')?.addEventListener('click', this.onLogout);
    }

    if (this.onDeleteAccount) {
      const deleteBtn = this.root.querySelector('#btn-settings-delete-account');
      deleteBtn?.addEventListener('click', () => {
        const confirmed = window.confirm(t('settings.deleteAccountConfirm'));
        if (confirmed) {
          this.onDeleteAccount?.();
        }
      });
    }

    // Color swatches
    this.root.querySelectorAll('.settings-color-swatch').forEach((el) => {
      el.addEventListener('click', () => {
        if ((el as HTMLElement).dataset.locked === 'true') return; // rank-gated color
        const idx = Number((el as HTMLElement).dataset.colorIndex);
        if (!isNaN(idx)) {
          localStorage.setItem('zk-playerColor', String(idx));
          this.showSettings(); // Re-render to update selection
        }
      });
    });

    this.focusFirst();
  }

  private bindControls(): void {
    this.root.querySelector('#btn-controls-back')?.addEventListener('click', () => {
      this.controlsOpen = false;
      this.showSettings();
    });
    this.focusFirst();
  }

  private bindTutorial(): void {
    this.root.querySelector('#btn-tutorial-back')?.addEventListener('click', () => {
      this.closeTutorial();
    });
    this.focusFirst();
  }

  private bindPauseMenu(): void {
    this.root.querySelector('#btn-resume')?.addEventListener('click', this.onResume);
    this.root.querySelector('#btn-quit')?.addEventListener('click', this.onQuit);

    if (this.onFeedback) {
      this.root.querySelector('#btn-feedback')?.addEventListener('click', this.onFeedback);
    }

    const langBtn = this.root.querySelector<HTMLButtonElement>('#btn-toggle-lang');
    langBtn?.addEventListener('click', () => {
      const current = getLocale();
      const next: Locale = current === 'en' ? 'de' : 'en';
      void switchLocale(next).then(() => {
        this.onLanguageChange?.(next);
        this.show('PAUSED');
      });
    });

    // Volume slider in pause menu (master only for quick access)
    const pauseMasterSlider = this.root.querySelector<HTMLInputElement>('#pause-slider-master');
    const pauseMasterLabel = this.root.querySelector<HTMLElement>('#pause-label-master');
    pauseMasterSlider?.addEventListener('input', () => {
      const val = parseInt(pauseMasterSlider.value, 10) / 100;
      if (pauseMasterLabel) pauseMasterLabel.textContent = `${pauseMasterSlider.value}%`;
      this.onVolumeChange?.('master', val);
    });

    const vfxBtn = this.root.querySelector<HTMLButtonElement>('#btn-toggle-vfx');
    vfxBtn?.addEventListener('click', () => {
      const isVfxOff = localStorage.getItem('zk-vfx-disabled') === 'true';
      const newDisabled = !isVfxOff;
      localStorage.setItem('zk-vfx-disabled', String(newDisabled));
      vfxBtn.textContent = newDisabled ? t('pause.enableVFX') : t('pause.disableVFX');
      this.onToggleVFX?.(newDisabled);
    });

    this.focusFirst();
  }

  private bindGameOver(stats?: GameOverStats): void {
    this.root.querySelector('#btn-play-again')?.addEventListener('click', this.onStart);
    if (this.onReturnToLobby) {
      this.root.querySelector('#btn-return-lobby')?.addEventListener('click', this.onReturnToLobby);
    }
    if (this.onRetryCampaign) {
      this.root.querySelector('#btn-retry-campaign')?.addEventListener('click', this.onRetryCampaign);
    }
    if (this.onCampaignSelect) {
      this.root.querySelector('#btn-campaign-select')?.addEventListener('click', this.onCampaignSelect);
    }
    this.root.querySelector('#btn-go-menu')?.addEventListener('click', this.onQuit);

    const copyBtn = this.root.querySelector<HTMLButtonElement>('#btn-copy-seed');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const seedEl = copyBtn.previousElementSibling;
        const text = seedEl?.textContent;
        const seedText = text ? text.replace(/^SEED:\s*/, '').trim() : '';
        if (seedText) {
          const url = `${window.location.origin}/play?seed=${encodeURIComponent(seedText)}`;
          // A denied or unavailable clipboard used to be swallowed by `void`:
          // the button did nothing at all and the player had no way to tell
          // whether the seed had been copied (#595).
          navigator.clipboard.writeText(url).then(
            () => {
              copyBtn.textContent = '✔';
              setTimeout(() => {
                copyBtn.textContent = t('gameOver.copySeed');
              }, 1500);
            },
            () => {
              copyBtn.textContent = t('gameOver.copyFailed');
              setTimeout(() => {
                copyBtn.textContent = t('gameOver.copySeed');
              }, 2500);
            },
          );
        }
      });
    }

    // Same map button — replay with the same seed
    const sameMapBtn = this.root.querySelector<HTMLButtonElement>('#btn-same-map');
    sameMapBtn?.addEventListener('click', () => {
      const seed = stats?.seedCode;
      if (seed) {
        localStorage.setItem('zk-same-seed', seed);
      }
      this.onStart();
    });

    // Share button — copy a summary text to clipboard
    const shareBtn = this.root.querySelector<HTMLButtonElement>('#btn-share');
    shareBtn?.addEventListener('click', () => {
      const seed = stats?.seedCode ?? '';
      const text = `Zombie Killer | Welle ${String(stats?.wave ?? 0)} | ${String(stats?.kills ?? 0)} Kills | Seed: ${seed} | ${window.location.origin}`;
      const btn = shareBtn;
      navigator.clipboard.writeText(text).then(
        () => {
          btn.textContent = t('gameOver.shareCopied');
          setTimeout(() => {
            btn.textContent = t('gameOver.share');
          }, 2000);
        },
        () => {
          btn.textContent = t('gameOver.copyFailed');
          setTimeout(() => {
            btn.textContent = t('gameOver.share');
          }, 2500);
        },
      );
    });

    const saveBtn = this.root.querySelector<HTMLButtonElement>('#btn-save-score');
    const nickInput = this.root.querySelector<HTMLInputElement>('#input-score-nick');
    const statusEl = this.root.querySelector<HTMLElement>('#save-score-status');
    if (saveBtn && nickInput && statusEl && this.onSaveScore) {
      const doSave = this.onSaveScore;
      saveBtn.addEventListener('click', () => {
        const nick = nickInput.value.trim();
        if (nick.length < NICKNAME_MIN_LENGTH || nick.length > NICKNAME_MAX_LENGTH) {
          statusEl.textContent = t('gameOver.invalidNickname');
          statusEl.style.color = 'var(--danger-text)';
          return;
        }
        localStorage.setItem('zk-nickname', nick);
        saveBtn.disabled = true;
        statusEl.textContent = t('gameOver.saving');
        statusEl.style.color = 'var(--text-tertiary)';
        void doSave(nick).then((ok) => {
          if (ok) {
            statusEl.textContent = t('gameOver.saved');
            statusEl.style.color = 'var(--hp-full)';
          } else {
            statusEl.textContent = t('gameOver.saveFailed');
            statusEl.style.color = 'var(--danger-text)';
            saveBtn.disabled = false;
          }
        });
      });
    }

    this.focusFirst();
  }

  /** Focus the first enabled button in the menu for keyboard navigation. */
  private focusFirst(): void {
    const btn = this.root.querySelector<HTMLElement>('button:not([disabled])');
    btn?.focus();
  }
}
