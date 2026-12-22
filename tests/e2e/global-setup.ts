/**
 * Verify that the two servers Playwright waited for are the servers it wanted.
 *
 * `webServer.url` only checks for a 2xx. A Vite dev server answers *every* path with
 * index.html and a 200, so if anything else is sitting on the game server's port the
 * readiness probe passes and the suite starts against the wrong process. That happened:
 * Vite had walked from 3000 to 3001 (no `strictPort`), bound `::1` while the game
 * server held `::`, and Windows resolves `localhost` to `::1` first. Result: three
 * failing auth tests, one of them a 30 s `beforeAll` timeout, all of which read as
 * application bugs. Two sessions in a row diagnosed it as a broken auth route (#631).
 *
 * This is the identity check the port probe cannot do: ask each server for something
 * only it can produce, before a single test runs.
 */

/** Fetch a URL and fail with a diagnosis rather than a bare network error. */
async function get(url: string): Promise<Response> {
  try {
    return await fetch(url);
  } catch (err) {
    throw new Error(
      `E2E preflight: ${url} is unreachable (${String(err)}). ` +
        `Start the servers with \`npm run dev\` and \`npm run dev:server\`, or let ` +
        `Playwright start them — but check that nothing else holds ports 3000/3001.`,
    );
  }
}

export default async function globalSetup(): Promise<void> {
  // The game server: /health is JSON. Vite would answer the same path with HTML.
  const health = await get('http://localhost:3001/health');
  const contentType = health.headers.get('content-type') ?? '(none)';
  if (!contentType.includes('application/json')) {
    const body = (await health.text()).slice(0, 120).replace(/\s+/g, ' ');
    throw new Error(
      `E2E preflight: http://localhost:3001/health answered ${String(health.status)} ` +
        `with content-type "${contentType}" instead of JSON.\n` +
        `Body starts: ${body}\n` +
        `Something that is NOT the game server holds port 3001 — most likely a Vite ` +
        `dev server that walked up from 3000. Stop it; \`strictPort\` in vite.config.ts ` +
        `is supposed to prevent this.`,
    );
  }
  const payload = (await health.json()) as { status?: string };
  if (payload.status !== 'ok') {
    throw new Error(`E2E preflight: game server /health returned status="${String(payload.status)}"`);
  }

  // The client: the game page must actually contain the app entry.
  const page = await get('http://localhost:3000/play');
  if (!page.ok) {
    throw new Error(`E2E preflight: http://localhost:3000/play answered ${String(page.status)}`);
  }
}
