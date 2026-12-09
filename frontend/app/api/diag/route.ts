import { promises as fs } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

async function findLayoutFile(dir: string, depth = 0): Promise<string | null> {
  if (depth > 5) return null;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const en of entries) {
    const full = path.join(dir, en.name);
    if (en.isFile() && en.name.endsWith('.js')) {
      const txt = await fs.readFile(full, 'utf8').catch(() => '');
      if (txt.includes('--font-montserrat') || txt.includes('lineup_theme')) return full;
    } else if (en.isDirectory()) {
      const r = await findLayoutFile(full, depth + 1);
      if (r) return r;
    }
  }
  return null;
}

export async function GET() {
  const appDir = path.join(process.cwd(), '.next', 'server', 'app');
  const out: Record<string, unknown> = { diag: 'v2-2026-12-09' };

  try {
    out.buildId = (await fs.readFile(path.join(process.cwd(), '.next', 'BUILD_ID'), 'utf8')).trim();
  } catch { out.buildId = 'MISSING'; }

  try {
    out.appDirFiles = (await fs.readdir(appDir)).slice(0, 40);
  } catch (e) { out.appDirFiles = 'ERR: ' + (e as Error).message; }

  const layoutPath = await findLayoutFile(path.join(process.cwd(), '.next'));
  if (layoutPath) {
    const txt = await fs.readFile(layoutPath, 'utf8');
    out.compiledLayout = {
      path: layoutPath.replace(process.cwd(), ''),
      size: txt.length,
      hasHtmlOpen: /["']html["']/.test(txt),
      hasBodyOpen: /["']body["']/.test(txt),
      hasTheme: txt.includes('lineup_theme'),
      hasMontserratVar: txt.includes('--font-montserrat'),
      snippet: txt.slice(0, 150),
    };
  } else {
    out.compiledLayout = 'NOT FOUND (no file contains --font-montserrat or lineup_theme)';
  }

  try {
    const port = process.env.PORT ?? '3000';
    const r = await fetch(`http://127.0.0.1:${port}/login?selfdiag=${Date.now()}`);
    const html = await r.text();
    out.selfFetch = {
      status: r.status,
      hasHtmlTag: html.includes('<html'),
      hasDoctype: html.includes('<!DOCTYPE'),
      hasTheme: html.includes('lineup_theme'),
      len: html.length,
      start: html.slice(0, 100),
    };
  } catch (e) { out.selfFetch = 'ERR: ' + (e as Error).message; }

  return Response.json(out);
}