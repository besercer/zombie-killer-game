/**
 * Admin Dashboard — orchestrator.
 * Loads data, assembles views, wires event delegation.
 * Render functions live in ./admin-views.ts.
 */

import type {
  AdminUser,
  DailyActivity,
  DifficultyStats,
  FeedbackItem,
  LogEntry,
  Overview,
  TopPlayer,
} from './admin-views';
import {
  escHtml,
  levelColor,
  renderActivityChart,
  renderDifficulty,
  renderFeedback,
  renderLogs,
  renderOverview,
  renderTopPlayers,
  renderUsers,
} from './admin-views';

async function apiFetch<T>(url: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(url, opts);
  if (res.status === 401 || res.status === 403) {
    const app = document.getElementById('admin-app');
    if (app) {
      app.innerHTML = `<div style="color:#ff6060;padding:2rem;text-align:center">
        <h2 style="font-size:1.5rem;margin-bottom:0.5rem">403 Forbidden</h2>
        <p style="color:rgba(255,255,255,0.5)">This page is restricted to administrators.</p>
        <a href="/" style="color:var(--accent-primary,#00ff7f);text-decoration:none">← Back to home</a>
      </div>`;
    }
    throw new Error('Forbidden');
  }
  const json = (await res.json()) as { data: T };
  return json.data;
}

async function refreshLogs(): Promise<void> {
  const levelSelect = document.getElementById('log-level-filter') as HTMLSelectElement | null;
  const searchInput = document.getElementById('log-search') as HTMLInputElement | null;
  const level = levelSelect?.value ?? '';
  const search = searchInput?.value ?? '';
  const params = new URLSearchParams();
  if (level) params.set('level', level);
  if (search) params.set('search', search);
  params.set('limit', '200');

  try {
    const logs = await apiFetch<LogEntry[]>(`/api/v1/admin/logs?${params.toString()}`);
    const tbody = document.querySelector('#logs-table tbody');
    if (tbody) {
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
      tbody.innerHTML =
        rows ||
        '<tr><td colspan="4" style="padding:16px;text-align:center;color:rgba(255,255,255,0.3)">No log entries.</td></tr>';
    }
  } catch {
    // Silently fail — logs section already rendered
  }
}

async function init(): Promise<void> {
  const app = document.getElementById('admin-app');
  if (!app) return;
  app.innerHTML =
    '<div style="color:rgba(255,255,255,0.5);text-align:center;padding:4rem">Loading admin dashboard...</div>';

  try {
    const [overview, activity, users, feedback, difficulty, topPlayers, logs] = await Promise.all([
      apiFetch<Overview>('/api/v1/admin/overview'),
      apiFetch<DailyActivity[]>('/api/v1/admin/activity'),
      apiFetch<AdminUser[]>('/api/v1/admin/users'),
      apiFetch<FeedbackItem[]>('/api/v1/admin/feedback'),
      apiFetch<DifficultyStats[]>('/api/v1/admin/stats/difficulty'),
      apiFetch<TopPlayer[]>('/api/v1/admin/stats/top-players'),
      apiFetch<LogEntry[]>('/api/v1/admin/logs?limit=200'),
    ]);

    app.innerHTML = `
      <header style="border-bottom:1px solid rgba(255,255,255,0.1);margin-bottom:2rem;padding-bottom:1rem;display:flex;justify-content:space-between;align-items:center">
        <h1 style="color:var(--accent-primary,#00ff7f);font-size:1.5rem;margin:0">Zombie Killer — Admin Dashboard</h1>
        <a href="/" style="color:rgba(255,255,255,0.4);text-decoration:none;font-size:0.875rem">← Back to site</a>
      </header>
      ${renderOverview(overview)}
      ${renderActivityChart(activity)}
      ${renderDifficulty(difficulty)}
      ${renderTopPlayers(topPlayers)}
      ${renderUsers(users)}
      ${renderFeedback(feedback)}
      ${renderLogs(logs)}
    `;

    // Wire delete buttons
    app.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action="delete-user"]');
      if (!btn) return;
      const id = btn.dataset['id'];
      const username = btn.dataset['username'] ?? id ?? '';
      if (!id) return;
      if (
        !confirm(
          `Really delete user "${username}" (ID ${id})?\n\nThis will anonymize their account (GDPR). This action cannot be undone.`,
        )
      )
        return;
      void fetch(`/api/v1/admin/users/${id}`, { method: 'DELETE' }).then(() => {
        location.reload();
      });
    });

    // Wire role change dropdowns
    app.addEventListener('change', (e) => {
      const select = (e.target as HTMLElement).closest<HTMLSelectElement>(
        '[data-action="change-role"]',
      );
      if (select) {
        const id = select.dataset['id'];
        if (!id) return;
        void fetch(`/api/v1/admin/users/${id}/role`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: select.value }),
        }).then((res) => {
          if (res.ok) {
            select.style.color =
              select.value === 'admin'
                ? '#ffd700'
                : select.value === 'tester'
                  ? '#87ceeb'
                  : 'rgba(255,255,255,0.7)';
          } else {
            void res.json().then((body: { error?: string }) => {
              alert(body.error ?? 'Failed to update role');
            });
            location.reload();
          }
        });
        return;
      }

      // Wire feedback status change dropdowns
      const fbSelect = (e.target as HTMLElement).closest<HTMLSelectElement>(
        '[data-action="change-feedback-status"]',
      );
      if (fbSelect) {
        const id = fbSelect.dataset['id'];
        if (!id) return;
        void fetch(`/api/v1/admin/feedback/${id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: fbSelect.value }),
        }).then((res) => {
          if (res.ok) {
            fbSelect.style.color =
              fbSelect.value === 'new'
                ? '#ffd700'
                : fbSelect.value === 'done'
                  ? '#00ff7f'
                  : 'rgba(255,255,255,0.7)';
          }
        });
      }
    });

    // Wire user search (client-side filter on table rows)
    const searchInput = document.getElementById('user-search') as HTMLInputElement | null;
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const q = searchInput.value.toLowerCase();
        const rows = document.querySelectorAll<HTMLElement>('#user-table-body tr[data-username]');
        rows.forEach((row) => {
          const username = row.dataset['username'] ?? '';
          row.style.display = username.includes(q) ? '' : 'none';
        });
      });
    }

    // Wire log refresh + filters
    const logsRefreshBtn = document.getElementById('logs-refresh');
    if (logsRefreshBtn) {
      logsRefreshBtn.addEventListener('click', () => {
        void refreshLogs();
      });
    }
    const logLevelFilter = document.getElementById('log-level-filter');
    if (logLevelFilter) {
      logLevelFilter.addEventListener('change', () => {
        void refreshLogs();
      });
    }
    const logSearchInput = document.getElementById('log-search');
    if (logSearchInput) {
      let logSearchTimer = 0;
      logSearchInput.addEventListener('input', () => {
        clearTimeout(logSearchTimer);
        logSearchTimer = window.setTimeout(() => {
          void refreshLogs();
        }, 300);
      });
    }
  } catch (error) {
    // apiFetch already renders 403 Forbidden inline — other errors fall through here
    if ((error as Error).message !== 'Forbidden') {
      const app2 = document.getElementById('admin-app');
      if (app2) {
        app2.innerHTML = `<div style="color:#ff6060;padding:2rem;text-align:center">
          <p>Error loading dashboard. Try reloading the page.</p>
        </div>`;
      }
    }
  }
}

void init();
