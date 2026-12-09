/* eslint-disable @typescript-eslint/no-explicit-any */
import { promises as fs } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const appDir = path.join(process.cwd(), '.next', 'server', 'app');
  const out: Record<string, any> = { diag: 'v3-2026-12-09' };

  // Top-level files in .next/server/app
  try {
    const entries = await fs.readdir(appDir, { withFileTypes: true });
    out.topLevelJs = entries.filter(e => e.isFile() && e.name.endsWith('.js')).map(e => e.name).sort();
    out.hasLayoutJs = entries.some(e => e.name === 'layout.js');
  } catch (e) { out.topLevelErr = (e as Error).message; }

  // Compiled root layout candidates
  out.layoutCandidates = {} as Record<string, any>;
  for (const c of ['.next/server/app/layout.js', '.next/server/chunks/app/layout.js']) {
    try {
      const txt = await fs.readFile(path.join(process.cwd(), c), 'utf8');
      out.layoutCandidates[c] = {
        size: txt.length,
        hasHtml: /["']html["']/.test(txt),
        hasBody: /["']body["']/.test(txt),
        hasHead: /["']head["']/.test(txt),
        head300: txt.slice(0, 300),
      };
    } catch { out.layoutCandidates[c] = 'MISSING'; }
  }

  // Prerendered HTML files: opening tags present?
  out.prerendered = {} as Record<string, any>;
  for (const f of ['index.html', 'onboarding.html', 'app.html', '_not-found.html', 'login.html']) {
    try {
      const txt = await fs.readFile(path.join(appDir, f), 'utf8');
      out.prerendered[f] = {
        size: txt.length,
        hasDoctype: txt.includes('<!DOCTYPE'),
        hasHtml: txt.includes('<html'),
        hasHead: txt.includes('<head'),
        hasBody: txt.includes('<body'),
        hasTheme: txt.includes('lineup_theme'),
      };
    } catch { out.prerendered[f] = 'MISSING'; }
  }

  // Full self-fetch HTML
  try {
    const port = process.env.PORT ?? '3000';
    const r = await fetch(`http://127.0.0.1:${port}/login?selfdiag=${Date.now()}`);
    const html = await r.text();
    out.selfFetchFull = html;
  } catch (e) { out.selfFetchFull = 'ERR: ' + (e as Error).message; }

  return Response.json(out);
}