/* eslint-disable @typescript-eslint/no-explicit-any */
import { promises as fs } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

// Recursively find files containing a marker string (excluding the diag route itself)
async function grepDir(dir: string, marker: string, depth = 0, limit = 20): Promise<string[]> {
  if (depth > 6) return [];
  const out: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const en of entries) {
    const full = path.join(dir, en.name);
    if (en.isFile() && en.name.endsWith('.js') && !full.includes('api/diag')) {
      const txt = await fs.readFile(full, 'utf8').catch(() => '');
      if (txt.includes(marker)) out.push(full.replace(process.cwd(), '') + ' (' + txt.length + 'b)');
      if (out.length >= limit) return out;
    } else if (en.isDirectory()) {
      const r = await grepDir(full, marker, depth + 1, limit);
      out.push(...r);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export async function GET() {
  const serverDir = path.join(process.cwd(), '.next', 'server');
  const out: Record<string, any> = { diag: 'v4-2026-12-09' };

  // Where is the theme script compiled?
  out.themeScriptFiles = await grepDir(serverDir, 'lineup_theme:');
  // Where is the montserrat font variable compiled?
  out.montserratFiles = await grepDir(serverDir, '--font-montserrat');
  // Where is the root metadata compiled?
  out.rootMetaFiles = await grepDir(serverDir, 'умный планировщик задач');

  // Client reference manifest: what does the root layout map to?
  try {
    const manifestPath = path.join(process.cwd(), '.next', 'server', 'app', 'page_client-reference-manifest.js');
    const txt = await fs.readFile(manifestPath, 'utf8');
    // find root layout entry
    const rootIdx = txt.indexOf('"rootLayoutMainFiles"');
    out.manifestRootLayout = rootIdx >= 0 ? txt.slice(rootIdx, rootIdx + 300) : 'rootLayoutMainFiles NOT FOUND';
    const allIdx = txt.indexOf('"*":{"pages"');
    out.manifestSnippet = txt.slice(0, 200);
  } catch (e) { out.manifestErr = (e as Error).message; }

  // List .next/server/app/*.js and chunks count
  try {
    const appFiles = await fs.readdir(serverDir);
    out.serverDirs = appFiles;
  } catch (e) { out.serverDirsErr = (e as Error).message; }

  return Response.json(out);
}