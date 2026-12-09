import { promises as fs } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const dir = path.join(process.cwd(), '.next', 'server', 'app');
  let loginStart: string | null = null;
  let loginHasTheme = false;
  let loginHasHtmlTag = false;
  let bodyTag: string | null = null;
  try {
    const html = await fs.readFile(path.join(dir, 'login.html'), 'utf8');
    loginStart = html.slice(0, 120);
    loginHasTheme = html.includes('lineup_theme');
    loginHasHtmlTag = html.includes('<html');
    bodyTag = html.match(/<body[^>]*>/)?.[0] ?? null;
  } catch {
    loginStart = 'MISSING login.html';
  }
  let fonts: string[] = [];
  try {
    fonts = await fs.readdir(path.join(process.cwd(), 'public', 'fonts'));
  } catch {
    fonts = ['MISSING public/fonts'];
  }
  return Response.json({
    ok: true,
    diag: 'v1-2026-12-09',
    loginStart,
    loginHasTheme,
    loginHasHtmlTag,
    bodyTag,
    fonts,
    apiEnv: process.env.NEXT_PUBLIC_API_BASE_URL ?? null,
  });
}