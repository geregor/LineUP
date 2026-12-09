/* eslint-disable @typescript-eslint/no-explicit-any */
import { promises as fs } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const out: Record<string, any> = { diag: 'v9-2026-12-09', nodeVersion: process.version };
  const appDir = path.join(process.cwd(), '.next', 'server', 'app');

  // Build freshness: mtime of BUILD_ID and server.js
  try {
    const st = await fs.stat(path.join(process.cwd(), '.next', 'BUILD_ID'));
    out.buildIdMtime = st.mtime.toISOString();
  } catch (e) { out.buildIdStatErr = (e as Error).message; }
  try {
    out.buildId = (await fs.readFile(path.join(process.cwd(), '.next', 'BUILD_ID'), 'utf8')).trim();
  } catch (e) { out.buildIdErr = (e as Error).message; }

  // 1. Is the deployed root page.js the OLD code (server redirect) or NEW (client redirect)?
  try {
    const txt = await fs.readFile(path.join(appDir, 'page.js'), 'utf8');
    out.rootPage = {
      size: txt.length,
      hasServerRedirect: txt.includes('NEXT_REDIRECT') || /redirect\(["']/i.test(txt),
      hasUseEffect: txt.includes('useEffect'),
      hasDashboardRef: txt.includes('/app/dashboard'),
      snippet: txt.slice(0, 300),
    };
  } catch (e) { out.rootPageErr = (e as Error).message; }

  // 2. First bytes of prerendered html files
  out.htmlStarts = {} as Record<string, string>;
  for (const f of ['index.html', 'app.html', 'onboarding.html', '_not-found.html']) {
    try {
      const txt = await fs.readFile(path.join(appDir, f), 'utf8');
      out.htmlStarts[f] = txt.slice(0, 120);
    } catch { out.htmlStarts[f] = 'MISSING'; }
  }

  // 3. required-server-files.json files list
  try {
    const j = JSON.parse(await fs.readFile(path.join(process.cwd(), '.next', 'required-server-files.json'), 'utf8'));
    out.rsfFiles = j.files;
  } catch (e) { out.rsfErr = (e as Error).message; }

  // 4. Does the login page.js exist and what's in it?
  try {
    const txt = await fs.readFile(path.join(appDir, 'login', 'page.js'), 'utf8');
    out.loginPage = { size: txt.length, snippet: txt.slice(0, 200) };
  } catch (e) { out.loginPageErr = (e as Error).message; }

  return Response.json(out);
}