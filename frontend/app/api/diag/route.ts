import { promises as fs } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const appDir = path.join(process.cwd(), '.next', 'server', 'app');
  const out: Record<string, unknown> = { diag: 'v3-2026-12-09' };

  // Top-level files in .next/server/app with sizes
  try {
    const entries = await fs.readdir(appDir, { withFileTypes: true });
    out.topLevel = entries
      .filter(e => e.isFile())
      .map(e => e.name)
      .sort();
    out.hasLayoutJs = entries.some(e => e.name === 'layout.js');
  } catch (e) { out.topLevel = 'ERR: ' + (e as Error).message; }

  // Try to read compiled root layout from every plausible location
  const layoutCandidates = [
    '.next/server/app/layout.js',
    '.next/server/chunks/app/layout.js',
  ];
  out.layoutCandidates = {};
  for (const c of layoutCandidates) {
    try {
      const txt = await fs.readFile(path.join(process.cwd(), c), 'utf8');
      out.layoutCandidates[c] = {
        size: txt.length,
        hasHtml: /["']html["']/.test(txt),
        hasBody: /["']body["']/.test(txt),
        hasHead: /["']head["']/.test(txt),
        head400: txt.slice(0, 400),
      };
    } catch { out.layoutCandidates[c] = 'MISSING'; }
  }

  // Prerendered HTML files: do they have opening tags?
  const htmlFiles = ['index.html', 'onboarding.html', 'app.html', '_not-found.html', 'login.html'];
  out.prerendered = {};
  for (const f of htmlFiles) {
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

  // Full self-fetch HTML for structural analysis
  try {
    const port = process.env.PORT ?? '3000';
    const r = await fetch(`http://127.0.0.1:${port}/login?selfdiag=${Date.now()}`);
    const html = await r.text();
    out.selfFetchFull = html;
  } catch (e) { out.selfFetchFull = 'ERR: ' + (e as Error).message; }

  return Response.json(out);
}