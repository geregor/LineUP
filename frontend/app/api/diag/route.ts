/* eslint-disable @typescript-eslint/no-explicit-any */
import { promises as fs } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const out: Record<string, any> = { diag: 'v6-2026-12-09' };
  const serverDir = path.join(process.cwd(), '.next', 'server');

  // 1. What is chunks/224.js? (first 800 chars)
  try {
    const txt = await fs.readFile(path.join(serverDir, 'chunks', '224.js'), 'utf8');
    out.chunk224Start = txt.slice(0, 800);
    out.chunk224HasHtmlJsx = /jsx\(["']html["']|_jsx\(["']html["']|createElement\(["']html["']/.test(txt);
    out.chunk224HasBodyJsx = /jsx\(["']body["']|_jsx\(["']body["']/.test(txt);
    out.chunk224Len = txt.length;
  } catch (e) { out.chunk224Err = (e as Error).message; }

  // 2. Search ALL server chunks for compiled html/body JSX
  async function grepDir(dir: string, re: RegExp, depth = 0): Promise<string[]> {
    if (depth > 6) return [];
    const res: string[] = [];
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const en of entries) {
      const full = path.join(dir, en.name);
      if (en.isFile() && en.name.endsWith('.js')) {
        const txt = await fs.readFile(full, 'utf8').catch(() => '');
        if (re.test(txt)) res.push(en.name + ' (' + txt.length + 'b)');
      } else if (en.isDirectory()) {
        res.push(...await grepDir(full, re, depth + 1));
      }
    }
    return res;
  }
  out.htmlJsxIn = await grepDir(serverDir, /jsx\w*\(["']html["']/);
  out.bodyJsxIn = await grepDir(serverDir, /jsx\w*\(["']body["']/);
  out.langRuIn = await grepDir(serverDir, /lang:\s*["']ru["']/);

  // 3. required-server-files.json present?
  try {
    const txt = await fs.readFile(path.join(process.cwd(), '.next', 'required-server-files.json'), 'utf8');
    out.requiredServerFilesLen = txt.length;
    const j = JSON.parse(txt);
    out.rsfKeys = Object.keys(j);
    out.rsfVersion = j.version;
  } catch (e) { out.rsfErr = (e as Error).message; }

  // 4. RSC manifest ssrModuleMapping for root
  try {
    const txt = await fs.readFile(path.join(serverDir, 'app', 'page_client-reference-manifest.js'), 'utf8');
    const m = txt.match(/__RSC_MANIFEST\["\/page"\]=(\{.*?\});/s);
    out.rscRootMapping = m ? m[1].slice(0, 600) : 'pattern not found';
  } catch (e) { out.rscErr = (e as Error).message; }

  return Response.json(out);
}