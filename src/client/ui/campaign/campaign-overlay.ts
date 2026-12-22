import { CAMPAIGN_ACTS, CAMPAIGN_MISSIONS, type CampaignMission } from '@shared/config';

import type { CampaignState } from '../../game/campaign/campaign-state';
import { t } from '../../i18n/translator';
import { escapeHtml } from '../escape-html';

import { medalBadgeSvg, medalLabelKey } from './medal-badge';

/** Briefing artwork, if it has been generated. Rendered with a fallback. */
const BRIEFING_IMAGE_BASE = '/images/campaign/mission-';

/** localStorage flag so the epilogue is shown once, not after every replay. */
const EPILOGUE_SEEN_KEY = 'zk-campaign-epilogue-seen';

/** Unicode icons for known class IDs. */
const CLASS_ICONS: Record<string, string> = {
  soldier: '\u2295',
  medic: '\u271a',
  scout: '\u25c8',
  engineer: '\u2699',
  demolitions: '\ud83d\udca5',
};

interface CampaignCallbacks {
  onStartMission: (mission: CampaignMission) => void;
  onBack: () => void;
}

/**
 * Campaign mode overlay — mission selection and briefing screens.
 * Manages two views: mission list and mission briefing.
 */
export class CampaignOverlay {
  private readonly root: HTMLElement;
  private readonly callbacks: CampaignCallbacks;
  private readonly campaignState: CampaignState;
  private visible = false;
  private boundKeydown: ((e: KeyboardEvent) => void) | null = null;
  /** The delegated click handler is attached once, not once per render. */
  private clickBound = false;

  constructor(container: HTMLElement, callbacks: CampaignCallbacks, campaignState: CampaignState) {
    this.root = container;
    this.callbacks = callbacks;
    this.campaignState = campaignState;
  }

  get isVisible(): boolean {
    return this.visible;
  }

  show(): void {
    this.root.innerHTML = this.renderMissionSelect();
    this.root.style.display = '';
    this.visible = true;
    this.bindEvents();
  }

  hide(): void {
    if (this.boundKeydown) {
      window.removeEventListener('keydown', this.boundKeydown);
      this.boundKeydown = null;
    }
    this.root.innerHTML = '';
    this.root.style.display = 'none';
    this.visible = false;
  }

  /** Show the briefing for a specific mission. */
  showBriefing(mission: CampaignMission): void {
    this.root.innerHTML = this.renderBriefing(mission);
    this.bindEvents();
  }

  /** One mission card. */
  private renderMissionCard(mission: CampaignMission): string {
    const completed = this.campaignState.isCompleted(mission.id);
    const unlocked = this.campaignState.isUnlocked(mission.id);
    const statusClass = completed ? 'campaign-mission-complete' : unlocked ? '' : 'campaign-mission-locked';
    const medal = this.campaignState.getMedal(mission.id);
    const name = t(`campaign.mission.${mission.id}.name`);

    // Badge plus label: the tier must not depend on being able to tell three
    // small coloured discs apart.
    const medalHtml = medal
      ? `<span class="campaign-mission-medal" title="${t(medalLabelKey(medal))}">
           ${medalBadgeSvg(medal, '18px')}<span class="campaign-medal-label">${t(medalLabelKey(medal))}</span>
         </span>`
      : '';

    return `
      <button class="campaign-mission-card ${statusClass}"
              data-mission="${mission.id}"
              ${unlocked ? '' : 'disabled'}
              aria-label="${escapeHtml(name)}${medal ? ` — ${t(medalLabelKey(medal))}` : ''}">
        <div class="campaign-mission-number">${t('campaign.missionNumber', { num: mission.number })}</div>
        <div class="campaign-mission-name">${name}</div>
        <div class="campaign-mission-status">
          ${completed ? t('campaign.completed') : unlocked ? t('campaign.available') : t('campaign.locked')}
        </div>
        ${medalHtml}
      </button>
    `;
  }

  private renderMissionSelect(): string {
    // Grouped by act: the campaign is told in three movements, and a flat grid
    // of seven cards reads as a list of levels rather than a story.
    const acts = CAMPAIGN_ACTS.map((act) => {
      const missions = CAMPAIGN_MISSIONS.filter((m) => m.act === act.act);
      if (missions.length === 0) return '';
      return `
        <section class="campaign-act" aria-label="${t(act.titleKey)}">
          <header class="campaign-act-header">
            <h3 class="campaign-act-title">${t(act.titleKey)}</h3>
            <p class="campaign-act-subtitle">${t(act.subtitleKey)}</p>
          </header>
          <div class="campaign-mission-grid">
            ${missions.map((m) => this.renderMissionCard(m)).join('')}
          </div>
        </section>
      `;
    }).join('');

    const progress = this.campaignState.completedMissions.length;
    const total = CAMPAIGN_MISSIONS.length;
    const mastered = this.campaignState.isCampaignComplete;

    return `
      <div class="campaign-backdrop" role="dialog" aria-label="${t('campaign.title')}">
        <div class="campaign-panel">
          <div class="campaign-header">
            <h2 class="campaign-title">${t('campaign.title')}</h2>
            ${mastered
              ? `<span class="campaign-mastered-badge">${t('campaign.mastered.badge')}</span>`
              : `<span class="campaign-progress">${t('campaign.progress', { done: progress, total })}</span>`}
          </div>
          <p class="campaign-story-intro">${t('campaign.storyIntro')}</p>
          ${acts}
          <div class="campaign-footer">
            ${mastered && !this.epilogueSeen
              ? `<button class="menu-btn menu-btn-primary" data-action="epilogue">${t('campaign.epilogue.open')}</button>`
              : ''}
            <button class="menu-btn menu-btn-ghost" data-action="back">${t('lobby.back')}</button>
          </div>
        </div>
      </div>
    `;
  }

  private get epilogueSeen(): boolean {
    try {
      return localStorage.getItem(EPILOGUE_SEEN_KEY) === 'true';
    } catch {
      return false;
    }
  }

  /** The closing text after the finale. Shown once; the flag makes it opt-in after that. */
  private renderEpilogue(): string {
    return `
      <div class="campaign-backdrop" role="dialog" aria-label="${t('campaign.epilogue.title')}">
        <div class="campaign-panel campaign-epilogue">
          <h2 class="campaign-title">${t('campaign.epilogue.title')}</h2>
          <p class="campaign-briefing-flavour">${t('campaign.epilogue.body')}</p>
          <p class="campaign-epilogue-signoff">${t('campaign.epilogue.signoff')}</p>
          <div class="campaign-briefing-actions">
            <button class="menu-btn menu-btn-primary" data-action="back-to-select">${t('lobby.back')}</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderBriefing(mission: CampaignMission): string {
    const objectiveText = this.getObjectiveText(mission);
    const storyHtml = mission.storyKey
      ? `<p class="campaign-briefing-flavour">${t(mission.storyKey)}</p>`
      : '';

    const recommendedHtml = mission.recommendedClass
      ? (() => {
          const icon = CLASS_ICONS[mission.recommendedClass] ?? '';
          const label = t(`class.${mission.recommendedClass}`);
          return `
            <div class="campaign-recommended">
              <span class="campaign-label">${t('campaign.mission.recommended')}:</span>
              <span class="campaign-class-badge">${icon} ${label}</span>
            </div>`;
        })()
      : '';

    const bonusHtml = mission.bonusObjective
      ? `
        <div class="campaign-bonus-objective">
          <span class="campaign-label campaign-bonus-label">${t('campaign.mission.bonus')}:</span>
          <span class="campaign-bonus-desc">${t(mission.bonusObjective.descKey)}</span>
          <span class="campaign-bonus-reward">${t('campaign.mission.bonusReward', { amount: String(mission.bonusObjective.reward) })}</span>
        </div>`
      : '';

    return `
      <div class="campaign-backdrop" role="dialog" aria-label="${t(`campaign.mission.${mission.id}.name`)}">
        <div class="campaign-panel campaign-briefing">
          <div class="campaign-briefing-header">
            <span class="campaign-briefing-number">${t('campaign.missionNumber', { num: mission.number })}</span>
            <h2 class="campaign-briefing-name">${t(`campaign.mission.${mission.id}.name`)}</h2>
          </div>
          ${this.renderBriefingArt(mission)}
          <div class="campaign-briefing-story">
            ${storyHtml}
            <p>${t(`campaign.mission.${mission.id}.briefing`)}</p>
          </div>
          ${recommendedHtml}
          <div class="campaign-briefing-objective">
            <h3 class="campaign-objective-label">${t('campaign.objective')}</h3>
            <p class="campaign-objective-text">${objectiveText}</p>
          </div>
          ${bonusHtml}
          <div class="campaign-briefing-actions">
            <button class="menu-btn menu-btn-primary" data-action="start-mission" data-mission="${mission.id}">
              ${t('campaign.startMission')}
            </button>
            <button class="menu-btn menu-btn-ghost" data-action="back-to-select">
              ${t('lobby.back')}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Briefing artwork, if the asset exists.
   *
   * Rendered with an `onerror` that removes the figure, so the briefing stays
   * whole before the Phase-7 images are generated — the alternative would be a
   * broken-image icon in the middle of the panel on every mission.
   */
  private renderBriefingArt(mission: CampaignMission): string {
    const alt = t('campaign.briefingArtAlt', { mission: t(`campaign.mission.${mission.id}.name`) });
    const src = `${BRIEFING_IMAGE_BASE}${mission.id}.webp`;
    return `
      <figure class="campaign-briefing-art">
        <img src="${src}" alt="${escapeHtml(alt)}" loading="lazy" width="960" height="540"
             onerror="this.closest('figure').remove()">
      </figure>
    `;
  }

  private getObjectiveText(mission: CampaignMission): string {
    const obj = mission.objective;
    switch (obj.type) {
      case 'survive':
        return t('campaign.obj.survive', { waves: obj.waves ?? 0 });
      case 'collect':
        return t('campaign.obj.collect', { target: obj.target ?? 0 });
      case 'protect':
        return t('campaign.obj.protect', { waves: obj.waves ?? 0 });
      case 'killQuota':
        return t('campaign.obj.killQuota', { target: obj.target ?? 0, waves: obj.waves ?? 0 });
      case 'boss':
        return t('campaign.obj.boss');
      default:
        return '';
    }
  }

  private bindEvents(): void {
    // Remove previous keydown listener
    if (this.boundKeydown) {
      window.removeEventListener('keydown', this.boundKeydown);
    }

    // The click handler is delegated on `this.root`, which survives every
    // re-render — so it must be attached exactly once. It used to be added on
    // each render without removing the old one, which meant a mission clicked
    // after four renders fired the handler four times.
    if (!this.clickBound) {
      this.bindClickDelegation();
      this.clickBound = true;
    }

    this.boundKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.visible) {
        e.stopPropagation();
        this.callbacks.onBack();
      }
    };
    window.addEventListener('keydown', this.boundKeydown, true);
  }

  private bindClickDelegation(): void {
    // Mission card clicks
    this.root.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('[data-mission]');
      if (target && !target.hasAttribute('disabled')) {
        const missionId = target.getAttribute('data-mission');
        const action = target.getAttribute('data-action');

        if (action === 'start-mission' && missionId) {
          const mission = CAMPAIGN_MISSIONS.find((m) => m.id === missionId);
          if (mission) {
            this.callbacks.onStartMission(mission);
          }
        } else if (missionId && !action) {
          // Card clicked — show briefing
          const mission = CAMPAIGN_MISSIONS.find((m) => m.id === missionId);
          if (mission) {
            this.showBriefing(mission);
          }
        }
      }

      // Action buttons (back, back-to-select)
      const actionBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (actionBtn) {
        const action = actionBtn.getAttribute('data-action');
        if (action === 'back') {
          this.callbacks.onBack();
        } else if (action === 'back-to-select') {
          this.root.innerHTML = this.renderMissionSelect();
          this.bindEvents();
        } else if (action === 'epilogue') {
          try {
            localStorage.setItem(EPILOGUE_SEEN_KEY, 'true');
          } catch {
            // Private mode — the epilogue simply stays offered.
          }
          this.root.innerHTML = this.renderEpilogue();
          this.bindEvents();
        }
      }
    });
  }
}
