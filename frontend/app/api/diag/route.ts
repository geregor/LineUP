/* eslint-disable @typescript-eslint/no-explicit-any */
import { promises as fs } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const out: Record<string, any> = { diag: 'v5-2026-12-09' };

  // app-paths-manifest: which files does Next use for each route?
  try {
    const txt = await fs.readFile(path.join(process.cwd(), '.next', 'server', 'app-paths-manifest.json'), 'utf8');
    out.appPathsManifest = JSON.parse(txt);
  } catch (e) { out.appPathsErr = (e as Error).message; }

  // Build manifest (lists all build artifacts)
  try {
    const txt = await fs.readFile(path.join(process.cwd(), '.next', 'BUILD_MANIFEST'), 'utf8');
    const bm = JSON.parse(txt);
    out.buildManifestKeys = Object.keys(bm);
    // root layout related
    out.rootPages = bm['/page'] || null;
  } catch (e) { out.bmErr = (e as Error).message; }

  // Check if the compiled root layout file referenced by manifest exists
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(process.cwd(), '.next', 'server', 'app-paths-manifest.json'), 'utf8'));
    out.fileChecks = {};
    for (const [route, files] of Object.entries(manifest)) {
      const checks: Record<string, boolean> = {};
      for (const f of files as string[]) {
        const full = path.join(process.cwd(), '.next', 'server', f);
        checks[f] = await fs.stat(full).then(() => true).catch(() => false);
      }
      out.fileChecks[route] = checks;
    }
  } catch (e) { out.fileChecksErr = (e as Error).message; }

  return Response.json(out);
}