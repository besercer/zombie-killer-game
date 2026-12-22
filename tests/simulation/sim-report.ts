import type { SimResult } from './sim-types';

/**
 * Turns simulation runs into a Markdown report plus a machine-readable payload,
 * so a Before/After comparison of a balance change is a diff rather than a
 * subjective impression.
 */

function row(cells: (string | number)[]): string {
  return `| ${cells.join(' | ')} |`;
}

export function renderReport(results: SimResult[], title: string): string {
  const lines: string[] = [
    `# ${title}`,
    '',
    'Erzeugt von `npm run test:sim` (headless, deterministisch — echte Server-Systeme,',
    'Bot-Spieler statt Socket). Zahlen sind reproduzierbar bei gleichem Seed.',
    '',
    '> **Aussagekraft:** Der Bot nutzt dasselbe A* wie die Zombies und hält sich auf',
    '> der Tile-Spur, erreicht also auch Ziele hinter Geometrie. Gameplay-Zufall',
    '> (Spawn-Auswahl, Modifier, Loot, Streuung) ist geseedet — gleicher Seed ergibt',
    '> denselben Verlauf. Wellen, die trotzdem in den Watchdog laufen, sind unten mit',
    '> **Abbruch: JA** markiert; deren Dauer ist eine Untergrenze, kein Messwert.',
    '',
  ];

  for (const r of results) {
    const o = r.options;
    lines.push(
      `## ${o.difficulty} · Seed ${String(o.seed)} · Wellen ${String(r.waves[0]?.waveNumber ?? 1)}–${String(o.endWave)}` +
        (o.godMode === true ? ' · God-Mode' : ''),
      '',
      `Endwaffe: \`${r.finalWeapon}\` (Munition ${String(r.finalAmmo)})`,
      '',
      r.diedAtWave !== null
        ? `**Bot gestorben in Welle ${String(r.diedAtWave)}.**`
        : '_Bot hat den gesamten Bereich überlebt._',
      '',
      row(['Welle', 'Zombies', 'Kills', 'Dauer s', 'HP-Verlust', 'HP Ende', 'Verdient', 'Ausgegeben', 'Boss', 'Modifier', 'Abbruch']),
      row(['---:', '---:', '---:', '---:', '---:', '---:', '---:', '---:', '---', '---', '---']),
    );
    for (const w of r.waves) {
      lines.push(row([
        w.waveNumber,
        w.plannedZombies,
        w.killed,
        w.durationSec,
        w.damageTaken,
        w.hpEnd,
        w.earned,
        w.spent,
        w.isBossWave ? `${w.bossType ?? '?'} (${String(Math.round((w.bossFightTicks * 1000) / 60 / 100) / 10)}s)` : '—',
        w.modifier ?? '—',
        w.timedOut ? '**JA**' : '',
      ]));
    }
    lines.push('');
  }

  const anyTimeout = results.some((r) => r.waves.some((w) => w.timedOut));
  if (anyTimeout) {
    lines.push(
      '> **Achtung:** Mindestens eine Welle lief in den Watchdog. Das heißt, die Welle',
      '> wurde abgebrochen statt beendet — die Dauer dieser Zeile ist eine Untergrenze,',
      '> kein Messwert.',
      '',
    );
  }

  return lines.join('\n');
}

/** Compact machine-readable form for Before/After diffs. */
export function toJson(results: SimResult[]): string {
  return JSON.stringify(
    results.map((r) => ({
      difficulty: r.options.difficulty,
      seed: r.options.seed,
      diedAtWave: r.diedAtWave,
      waves: r.waves.map((w) => ({
        wave: w.waveNumber,
        zombies: w.plannedZombies,
        sec: w.durationSec,
        dmg: w.damageTaken,
        earned: w.earned,
        timedOut: w.timedOut,
      })),
    })),
    null,
    2,
  );
}
