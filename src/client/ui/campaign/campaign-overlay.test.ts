// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignOverlay } from './campaign-overlay';

// Mock i18n — return the key as-is
vi.mock('../../i18n/translator', () => ({
  t: (key: string) => key,
}));

// Mock shared config
vi.mock('@shared/config', () => ({
  // Two acts so the act grouping is exercised, not just the flat path.
  CAMPAIGN_ACTS: [
    { act: 1, titleKey: 'campaign.act1.title', subtitleKey: 'campaign.act1.subtitle' },
    { act: 2, titleKey: 'campaign.act2.title', subtitleKey: 'campaign.act2.subtitle' },
    { act: 3, titleKey: 'campaign.act3.title', subtitleKey: 'campaign.act3.subtitle' },
  ],
  CAMPAIGN_MISSIONS: [
    {
      id: 'ground_zero',
      number: 1,
      act: 1,
      objective: { type: 'survive', waves: 3 },
      storyKey: 'campaign.mission.ground_zero.story',
      recommendedClass: 'soldier',
      bonusObjective: null,
    },
    {
      id: 'supply_run',
      number: 2,
      act: 2,
      objective: { type: 'collect', target: 5 },
      storyKey: null,
      recommendedClass: null,
      bonusObjective: null,
    },
  ],
}));

// Minimal CampaignState mock
function createMockCampaignState() {
  return {
    isCompleted: vi.fn(() => false),
    isUnlocked: vi.fn(() => true),
    getMedal: vi.fn(() => null),
    completedMissions: [],
    isCampaignComplete: false,
  };
}

describe('CampaignOverlay', () => {
  let container: HTMLElement;
  let callbacks: { onStartMission: ReturnType<typeof vi.fn>; onBack: ReturnType<typeof vi.fn> };
  let overlay: CampaignOverlay;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    callbacks = { onStartMission: vi.fn(), onBack: vi.fn() };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument
    overlay = new CampaignOverlay(container, callbacks, createMockCampaignState() as any);
  });

  it('is hidden by default', () => {
    expect(overlay.isVisible).toBe(false);
  });

  it('becomes visible after show()', () => {
    overlay.show();
    expect(overlay.isVisible).toBe(true);
    expect(container.innerHTML).not.toBe('');
  });

  it('renders mission cards', () => {
    overlay.show();
    const cards = container.querySelectorAll('[data-mission]');
    expect(cards.length).toBe(2);
  });

  it('hides and clears content on hide()', () => {
    overlay.show();
    overlay.hide();
    expect(overlay.isVisible).toBe(false);
    expect(container.innerHTML).toBe('');
  });

  it('calls onBack when back button is clicked', () => {
    overlay.show();
    const backBtn = container.querySelector('[data-action="back"]') as HTMLButtonElement;
    backBtn.click();
    expect(callbacks.onBack).toHaveBeenCalled();
  });

  it('renders briefing when showBriefing is called', () => {
    overlay.show();
    const mission = {
      id: 'ground_zero',
      number: 1,
      objective: { type: 'survive' as const, waves: 3 },
      storyKey: 'campaign.mission.ground_zero.story',
      recommendedClass: 'soldier',
      bonusObjective: null,
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument
    overlay.showBriefing(mission as any);
    expect(container.querySelector('.campaign-briefing')).toBeTruthy();
  });

  it('groups missions under their act headers', () => {
    overlay.show();

    const acts = container.querySelectorAll('.campaign-act');
    // Act 3 has no mission in the fixture, so it must not render an empty section.
    expect(acts).toHaveLength(2);
    expect(container.querySelectorAll('.campaign-mission-card')).toHaveLength(2);
  });

  it('attaches the delegated click handler exactly once across re-renders', () => {
    // bindEvents() used to add a new click listener on every render without
    // removing the old one, so a mission clicked after N renders fired the
    // callback N times. Counting addEventListener on the container is the only
    // way to see that from outside.
    const spy = vi.spyOn(container, 'addEventListener');

    overlay.show();
    overlay.show();
    overlay.show();

    const clickBindings = spy.mock.calls.filter(([type]) => type === 'click');
    expect(clickBindings).toHaveLength(1);
    spy.mockRestore();
  });

  it('fires onBack once per click, not once per previous render', () => {
    overlay.show();
    overlay.show();
    overlay.show();

    const backBtn = container.querySelector('[data-action="back"]') as HTMLButtonElement;
    backBtn.click();

    expect(callbacks.onBack).toHaveBeenCalledTimes(1);
  });
});
