/**
 * Admin Dashboard — HTML render functions.
 * Pure functions that produce HTML strings from data. No DOM manipulation.
 */

export interface Overview {
  totalUsers: number;
  totalGames: number;
  totalKills: number;
  gamesLast24h: number;
  activeSessions: number;
}

export interface DailyActivity {
  date: string;
  games: number;
  kills: number;
}

export interface AdminUser {
  id: number;
  username: string;
  role: string;
  createdAt: string;
}

export interface FeedbackItem {
  id: number;
  category: string;
  message: string;
  status: string;
  nickname: string;
  createdAt: string;
}

export interface DifficultyStats {
  difficulty: string;
  count: number;
  percentage: number;
}

export interface TopPlayer {
  nickname: string;
  totalGames: number;
  totalKills: number;
  bestWave: number;
  totalBossKills: number;
}

export interface LogEntry {
  timestamp: string;
  level: string;
  scope: string;
  message: string;
  context?: Record<string, unknown>;
}

export const FEEDBACK_STATUSES = ['new', 'reviewed', 'accepted', 'rejected', 'done'] as const;

export function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function roleOption(value: string, current: string): string {
  return `<option value="${escHtml(value)}"${value === current ? ' selected' : ''}>${escHtml(value)}</option>`;
}

function statusOption(value: string, current: string): string {
  return `<option value="${escHtml(value)}"${value === current ? ' selected' : ''}>${escHtml(value)}</option>`;
}

export function renderOverview(data: Overview): string {
  const stats: [string, string][] = [
    ['Users', String(data.totalUsers)],
    ['Total Games', String(data.totalGames)],
    ['Total Kills', String(data.totalKills)],
    ['Games (24h)', String(data.gamesLast24h)],
    ['Active Sessions', String(data.activeSessions)],
  ];
  return `
    <section style="margin-bottom:2rem">
      <h2 style="color:var(--accent-primary,#00ff7f);margin-bottom:1rem;font-size:1.1rem">Server Overview</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:1rem">
        ${stats
          .map(
            ([label, value]) => `
          <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:1rem;text-align:center">
            <div style="font-size:1.5rem;font-weight:700;color:var(--accent-primary,#00ff7f)">${escHtml(value)}</div>
            <div style="color:rgba(255,255,255,0.5);font-size:0.8rem;margin-top:4px">${escHtml(label)}</div>
          </div>`,
          )
          .join('')}
      </div>
    </section>`;
}

export function renderActivityChart(data: DailyActivity[]): string {
  if (data.length === 0) {
    return `<section style="margin-bottom:2rem">
      <h2 style="color:var(--accent-primary,#00ff7f);margin-bottom:1rem;font-size:1.1rem">Activity (Last 14 Days)</h2>
      <p style="color:rgba(255,255,255,0.4)">No activity data yet.</p>
    </section>`;
  }
  const maxGames = Math.max(...data.map((d) => d.games), 1);
  const bars = data
    .map((d) => {
      const h = Math.max(2, Math.round((d.games / maxGames) * 80));
      return `<div title="${escHtml(d.date)}: ${String(d.games)} games" style="display:inline-block;width:20px;height:${String(h)}px;background:var(--accent-primary,#00ff7f);margin:0 2px;border-radius:2px 2px 0 0;opacity:0.8;vertical-align:bottom"></div>`;
    })
    .join('');
  return `
    <section style="margin-bottom:2rem">
      <h2 style="color:var(--accent-primary,#00ff7f);margin-bottom:1rem;font-size:1.1rem">Activity (Last 14 Days)</h2>
      <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:1rem">
        <div style="height:88px;display:flex;align-items:flex-end">${bars}</div>
        <div style="color:rgba(255,255,255,0.3);font-size:0.75rem;margin-top:4px">
          ${data[0]?.date ?? ''} → ${data[data.length - 1]?.date ?? ''}
        </div>
      </div>
    </section>`;
}

export function renderUsers(users: AdminUser[]): string {
  const rows = users
    .map(
      (u) => `
    <tr style="border-bottom:1px solid rgba(255,255,255,0.05)" data-username="${escHtml(u.username.toLowerCase())}">
      <td style="padding:8px;color:rgba(255,255,255,0.4)">${String(u.id)}</td>
      <td style="padding:8px">${escHtml(u.username)}</td>
      <td style="padding:8px">
        <select data-action="change-role" data-id="${String(u.id)}"
          style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);color:${u.role === 'admin' ? '#ffd700' : u.role === 'tester' ? '#87ceeb' : 'rgba(255,255,255,0.7)'};border-radius:4px;padding:2px 6px;font-size:0.75rem;font-family:monospace;cursor:pointer">
          ${roleOption('player', u.role)}
          ${roleOption('tester', u.role)}
          ${roleOption('admin', u.role)}
        </select>
      </td>
      <td style="padding:8px;font-size:0.75rem;color:rgba(255,255,255,0.4)">${escHtml(u.createdAt.slice(0, 10))}</td>
      <td style="padding:8px">
        <button data-action="delete-user" data-id="${String(u.id)}" data-username="${escHtml(u.username)}"
          style="background:rgba(255,50,50,0.15);border:1px solid rgba(255,50,50,0.4);color:#ff8080;border-radius:4px;padding:2px 8px;cursor:pointer;font-size:0.75rem;font-family:monospace">
          Delete
        </button>
      </td>
    </tr>`,
    )
    .join('');
  return `
    <section style="margin-bottom:2rem">
      <h2 style="color:var(--accent-primary,#00ff7f);margin-bottom:1rem;font-size:1.1rem">Users (${String(users.length)})</h2>
      <div style="margin-bottom:0.75rem">
        <input id="user-search" type="text" placeholder="Search users..."
          style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.15);color:#fff;border-radius:4px;padding:6px 12px;font-size:0.85rem;font-family:monospace;width:240px;outline:none" />
      </div>
      <div style="overflow-x:auto;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.08);border-radius:8px">
        <table style="width:100%;border-collapse:collapse;font-size:0.875rem">
          <thead>
            <tr style="color:rgba(255,255,255,0.4);text-align:left;border-bottom:1px solid rgba(255,255,255,0.08)">
              <th style="padding:8px">ID</th>
              <th style="padding:8px">Username</th>
              <th style="padding:8px">Role</th>
              <th style="padding:8px">Joined</th>
              <th style="padding:8px">Actions</th>
            </tr>
          </thead>
          <tbody id="user-table-body">${rows || '<tr><td colspan="5" style="padding:16px;text-align:center;color:rgba(255,255,255,0.3)">No users found.</td></tr>'}</tbody>
        </table>
      </div>
    </section>`;
}

export function renderFeedback(feedback: FeedbackItem[]): string {
  const rows = feedback
    .map(
      (f) => `
    <tr style="border-bottom:1px solid rgba(255,255,255,0.05)">
      <td style="padding:8px;color:rgba(255,255,255,0.4)">${String(f.id)}</td>
      <td style="padding:8px">
        <span style="background:rgba(0,255,127,0.1);border-radius:4px;padding:1px 6px;font-size:0.75rem">${escHtml(f.category)}</span>
      </td>
      <td style="padding:8px;max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(f.message)}">${escHtml(f.message)}</td>
      <td style="padding:8px">
        <select data-action="change-feedback-status" data-id="${String(f.id)}"
          style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);color:${f.status === 'new' ? '#ffd700' : f.status === 'done' ? '#00ff7f' : 'rgba(255,255,255,0.7)'};border-radius:4px;padding:2px 6px;font-size:0.75rem;font-family:monospace;cursor:pointer">
          ${FEEDBACK_STATUSES.map((s) => statusOption(s, f.status)).join('')}
        </select>
      </td>
      <td style="padding:8px;font-size:0.75rem;color:rgba(255,255,255,0.4)">${escHtml(f.nickname)}</td>
      <td style="padding:8px;font-size:0.75rem;color:rgba(255,255,255,0.4)">${escHtml(f.createdAt.slice(0, 10))}</td>
    </tr>`,
    )
    .join('');
  return `
    <section style="margin-bottom:2rem">
      <h2 style="color:var(--accent-primary,#00ff7f);margin-bottom:1rem;font-size:1.1rem">
        Feedback (${String(feedback.length)})
        <a href="/api/v1/admin/feedback/export" style="font-size:0.75rem;color:rgba(255,255,255,0.4);text-decoration:none;margin-left:1rem;border:1px solid rgba(255,255,255,0.2);border-radius:4px;padding:2px 8px">
          CSV Export
        </a>
      </h2>
      <div style="overflow-x:auto;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.08);border-radius:8px">
        <table style="width:100%;border-collapse:collapse;font-size:0.875rem">
          <thead>
            <tr style="color:rgba(255,255,255,0.4);text-align:left;border-bottom:1px solid rgba(255,255,255,0.08)">
              <th style="padding:8px">ID</th>
              <th style="padding:8px">Category</th>
              <th style="padding:8px">Message</th>
              <th style="padding:8px">Status</th>
              <th style="padding:8px">Nickname</th>
              <th style="padding:8px">Date</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="6" style="padding:16px;text-align:center;color:rgba(255,255,255,0.3)">No feedback yet.</td></tr>'}</tbody>
        </table>
      </div>
    </section>`;
}

export function renderDifficulty(data: DifficultyStats[]): string {
  const bars = data
    .map(
      (d) => `
    <div style="margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;font-size:0.8rem;margin-bottom:2px">
        <span>${escHtml(d.difficulty)}</span>
        <span style="color:rgba(255,255,255,0.5)">${String(d.count)} (${String(d.percentage)}%)</span>
      </div>
      <div style="background:rgba(255,255,255,0.1);border-radius:4px;height:8px">
        <div style="background:var(--accent-primary,#00ff7f);height:8px;border-radius:4px;width:${String(d.percentage)}%;opacity:0.8"></div>
      </div>
    </div>`,
    )
    .join('');
  return `
    <section style="margin-bottom:2rem">
      <h2 style="color:var(--accent-primary,#00ff7f);margin-bottom:1rem;font-size:1.1rem">Difficulty Distribution</h2>
      <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:1rem;max-width:400px">
        ${bars || '<p style="color:rgba(255,255,255,0.4);margin:0">No game data yet.</p>'}
      </div>
    </section>`;
}

export function renderTopPlayers(players: TopPlayer[]): string {
  if (players.length === 0) {
    return `<section style="margin-bottom:2rem">
      <h2 style="color:var(--accent-primary,#00ff7f);margin-bottom:1rem;font-size:1.1rem">Top Players</h2>
      <p style="color:rgba(255,255,255,0.4)">No player stats yet.</p>
    </section>`;
  }
  const rows = players
    .map(
      (p, i) => `
    <tr style="border-bottom:1px solid rgba(255,255,255,0.05)">
      <td style="padding:8px;color:rgba(255,255,255,0.4)">${String(i + 1)}</td>
      <td style="padding:8px">${escHtml(p.nickname)}</td>
      <td style="padding:8px;color:var(--accent-primary,#00ff7f)">${String(p.totalKills)}</td>
      <td style="padding:8px">${String(p.bestWave)}</td>
      <td style="padding:8px">${String(p.totalGames)}</td>
      <td style="padding:8px;color:#cc5500">${String(p.totalBossKills)}</td>
    </tr>`,
    )
    .join('');
  return `
    <section style="margin-bottom:2rem">
      <h2 style="color:var(--accent-primary,#00ff7f);margin-bottom:1rem;font-size:1.1rem">Top Players (by Kills)</h2>
      <div style="overflow-x:auto;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.08);border-radius:8px">
        <table style="width:100%;border-collapse:collapse;font-size:0.875rem">
          <thead>
            <tr style="color:rgba(255,255,255,0.4);text-align:left;border-bottom:1px solid rgba(255,255,255,0.08)">
              <th style="padding:8px">#</th>
              <th style="padding:8px">Nickname</th>
              <th style="padding:8px">Kills</th>
              <th style="padding:8px">Best Wave</th>
              <th style="padding:8px">Games</th>
              <th style="padding:8px">Bosses</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>`;
}

export function levelColor(level: string): string {
  if (level === 'error') return '#ff6060';
  if (level === 'warn') return '#ffd700';
  if (level === 'debug') return 'rgba(255,255,255,0.3)';
  return 'rgba(255,255,255,0.7)';
}

export function renderLogs(logs: LogEntry[]): string {
  const rows = logs
    .map(
      (l) => `
    <tr style="border-bottom:1px solid rgba(255,255,255,0.03)">
      <td style="padding:4px 8px;font-size:0.7rem;color:rgba(255,255,255,0.3);white-space:nowrap">${escHtml(l.timestamp.slice(11, 23))}</td>
      <td style="padding:4px 8px;font-size:0.7rem;color:${levelColor(l.level)};text-transform:uppercase;font-weight:600">${escHtml(l.level)}</td>
      <td style="padding:4px 8px;font-size:0.7rem;color:#87ceeb">${escHtml(l.scope)}</td>
      <td style="padding:4px 8px;font-size:0.7rem;color:rgba(255,255,255,0.8)">${escHtml(l.message)}</td>
    </tr>`,
    )
    .join('');
  return `
    <section style="margin-bottom:2rem">
      <h2 style="color:var(--accent-primary,#00ff7f);margin-bottom:1rem;font-size:1.1rem">
        Server Logs
        <button id="logs-refresh" style="font-size:0.75rem;color:rgba(255,255,255,0.4);background:none;border:1px solid rgba(255,255,255,0.2);border-radius:4px;padding:2px 8px;cursor:pointer;margin-left:1rem;font-family:monospace">
          Refresh
        </button>
      </h2>
      <div style="display:flex;gap:0.5rem;margin-bottom:0.75rem;flex-wrap:wrap">
        <select id="log-level-filter" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.15);color:#fff;border-radius:4px;padding:4px 8px;font-size:0.8rem;font-family:monospace">
          <option value="">All levels</option>
          <option value="error">Error</option>
          <option value="warn">Warn</option>
          <option value="info">Info</option>
          <option value="debug">Debug</option>
        </select>
        <input id="log-search" type="text" placeholder="Search logs..."
          style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.15);color:#fff;border-radius:4px;padding:4px 8px;font-size:0.8rem;font-family:monospace;width:200px;outline:none" />
      </div>
      <div style="overflow-x:auto;background:rgba(0,0,0,0.3);border:1px solid rgba(255,255,255,0.08);border-radius:8px;max-height:400px;overflow-y:auto">
        <table id="logs-table" style="width:100%;border-collapse:collapse;font-family:monospace">
          <tbody>${rows || '<tr><td colspan="4" style="padding:16px;text-align:center;color:rgba(255,255,255,0.3)">No log entries.</td></tr>'}</tbody>
        </table>
      </div>
    </section>`;
}
