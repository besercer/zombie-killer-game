/**
 * Regression guard for the "orphan sound" class of bug.
 *
 * `AudioManager.play()` looks the sound up in `audioConfig.sounds` FIRST and
 * returns early when there is no entry — so a sound that is fully defined in
 * `SYNTH_BANK` and actively called from game code is still completely silent
 * if someone forgets the config entry. That happened to 15 sounds at once
 * (Sprint 71 / EPIC #600), including the achievement fanfare and the
 * last-zombie sting. Nothing failed — the game just went quiet.
 *
 * These tests make the two registries prove they agree.
 */

import { audioConfig } from '@shared/config';
import { THEMES } from '@shared/map/themes';
import { describe, expect, it } from 'vitest';


import { LOOP_DEFS, SYNTH_BANK } from './synth-bank';

const configuredSounds = new Set(Object.keys(audioConfig.sounds));

describe('audio registry consistency', () => {
  it('every SYNTH_BANK sound has an audio.json entry (or it plays silently)', () => {
    const orphans = Object.keys(SYNTH_BANK).filter((id) => !configuredSounds.has(id));
    expect(orphans).toEqual([]);
  });

  it('every LOOP_DEFS loop has an audio.json entry', () => {
    const orphans = Object.keys(LOOP_DEFS).filter((id) => !configuredSounds.has(id));
    expect(orphans).toEqual([]);
  });

  it('every music loop has a procedural fallback if its file fails to load', () => {
    // playLoop() tries the decoded file first and falls back to LOOP_DEFS.
    // Without a LOOP_DEFS entry a failed download means total silence — which
    // is what happened to the boss theme. Weather loops are deliberately
    // file-only (decorative, not load-bearing for atmosphere).
    const musicLoops = ['ambient_menu', 'ambient_prep', 'ambient_wave', 'ambient_boss', 'ambient_hive'];
    const withoutFallback = musicLoops.filter((id) => !(id in LOOP_DEFS));
    expect(withoutFallback).toEqual([]);
  });

  it('every configured sound can actually produce audio', () => {
    // A config entry is only playable if it is backed by a synth definition,
    // a procedural loop definition, or an audio file.
    const unplayable = Object.entries(audioConfig.sounds)
      .filter(([id, entry]) => {
        const hasFile = Boolean(entry.file) || (entry.files?.length ?? 0) > 0;
        return !hasFile && !(id in SYNTH_BANK) && !(id in LOOP_DEFS);
      })
      .map(([id]) => id);
    expect(unplayable).toEqual([]);
  });

  it('every loop a map theme names actually exists', () => {
    // Themes reference their music bed and room tone by string id. A typo or a
    // renamed entry is silent at runtime — playLoop() just returns. This is the
    // same failure mode as the orphan sounds above, one layer further out.
    const referenced = Object.values(THEMES).flatMap((theme) => [
      theme.ambientLoopId,
      ...(theme.envLoopId === undefined ? [] : [theme.envLoopId]),
    ]);
    expect(referenced.length).toBeGreaterThan(0);
    const missing = referenced.filter((id) => !configuredSounds.has(id));
    expect(missing).toEqual([]);
  });
});
