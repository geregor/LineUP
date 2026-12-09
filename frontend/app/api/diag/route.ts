/* eslint-disable @typescript-eslint/no-explicit-any */
import { promises as fs } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const out: Record<string, any> = { diag: 'v7-2026-12-09' };

  try {
    const txt = await fs.readFile(path.join(process.cwd(), '.next', 'server', 'chunks', '224.js'), 'utf8');
    // Find the compiled html tag and dump surrounding region
    const htmlIdx = txt.search(/jsx\w*\(["']html["']/);
    out.htmlRegion = htmlIdx >= 0 ? txt.slice(Math.max(0, htmlIdx - 300), htmlIdx + 700) : 'NOT FOUND';
    // Does 'body' appear anywhere as a tag?
    out.bodyOccurrences = (txt.match(/["']body["']/g) || []).length;
    out.bodyCtx = (() => { const i = txt.indexOf('"body"'); return i >= 0 ? txt.slice(Math.max(0,i-150), i+150) : 'no "body" string'; })();
    // Find 'head' tag
    out.headRegion = (() => { const i = txt.search(/jsx\w*\(["']head["']/); return i >= 0 ? txt.slice(Math.max(0,i-100), i+300) : 'no jsx("head"'; })();
    // Find the module that contains the layout (search for the theme script function start)
    const themeIdx = txt.indexOf('lineup_theme');
    out.themeRegion = themeIdx >= 0 ? txt.slice(Math.max(0, themeIdx - 400), themeIdx + 200) : 'NOT FOUND';
  } catch (e) { out.err = (e as Error).message; }

  // required-server-files: appDir + files list
  try {
    const j = JSON.parse(await fs.readFile(path.join(process.cwd(), '.next', 'required-server-files.json'), 'utf8'));
    out.rsfAppDir = j.appDir;
    out.rsfRelativeAppDir = j.relativeAppDir;
    out.rsfFilesCount = Array.isArray(j.files) ? j.files.length : 'not array';
    out.rsfFilesSample = Array.isArray(j.files) ? j.files.filter((f: string) => f.includes('layout') || f.includes('224')).slice(0, 10) : null;
  } catch (e) { out.rsfErr = (e as Error).message; }

  return Response.json(out);
}