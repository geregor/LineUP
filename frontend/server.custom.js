/*
 * Кастомный server.js для standalone-сборки Next 14.
 *
 * Зачем: в Docker-образе на Render серверный рендер отдаёт HTML-фрагмент —
 * без открывающих <!DOCTYPE>/<html>/<head>/<body> (при этом закрывающие
 * теги на месте), из-за чего браузер падает в hydration-ошибки, а форма
 * логина не рендерится. Локальная сборка того же коммита корректна,
 * поэтому вместо борьбы с окружением сборки чиним документ на уровне
 * сервера: перехватываем HTML-ответы, и если в них нет открывающего
 * <html> — достраиваю документную обвёртку, включая шрифт на <body>.
 */
const { createServer } = require('http');
const { parse } = require('url');
const fs = require('fs');

// Инлайним конфиг так же, как это делает оригинальный standalone server.js:
// без __NEXT_PRIVATE_STANDALONE_CONFIG Next пытается грузить next.config.mjs
// рантаймом и тянет за собой webpack-чанки, которых файл-трейсер standalone
// не подтянул (bundle5, loader-runner, ...). Читаем литерал конфига из
// оригинального server.js, скопированного в образ как server.orig.js.
try {
  const src = fs.readFileSync(require.resolve('./server.orig.js'), 'utf8');
  const m = src.match(/const nextConfig = (\{.*\})\s*\n/);
  if (m) {
    // Комpress отключаем: наш wrapper буферизует тело до отправки, а gzip
    // внутри Next-хендлера прокомментировал бы байты, которые мы чиним.
    const cfg = JSON.parse(m[1]);
    cfg.compress = false;
    process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(cfg);
  }
} catch (e) {
  console.warn('could not inline standalone config:', e.message);
}

const next = require('next');

const port = parseInt(process.env.PORT || '3000', 10);
const app = next({ dev: false, hostname: process.env.HOSTNAME || '0.0.0.0', port });
const handle = app.getRequestHandler();

const OPEN = '<!DOCTYPE html><html lang="ru"><head>';
const BODY_OPEN =
  '<body style="font-family:Montserrat,-apple-system,\'Segoe UI\',Arial,sans-serif">';

function fixFragment(html) {
  if (html.includes('<html')) return html;
  const divIdx = html.indexOf('<div');
  const headPart = divIdx > 0 ? html.slice(0, divIdx) : html;
  const bodyPart = divIdx > 0 ? html.slice(divIdx) : '';
  // Фрагмент уже заканчивается на </body></html> — обёртка закрывается сама.
  return OPEN + headPart + '</head>' + BODY_OPEN + bodyPart;
}

app.prepare().then(() => {
  createServer((req, res) => {
    // Корень: детерминированный редирект на /login (на проде / отдавал
    // 307 без Location — браузер не мог перейти).
    if (req.url === '/' || req.url === '') {
      res.writeHead(307, { Location: '/login' });
      res.end();
      return;
    }
    // Перехватываем только HTML-документы, статику и API не трогаем.
    const acceptsHtml = (req.headers.accept || '').includes('text/html') || (req.headers.accept || '').includes('*/*');
    if (!acceptsHtml || req.url.startsWith('/_next/') || req.url.startsWith('/api/')) {
      handle(req, res, parse(req.url, true));
      return;
    }
    res.setHeader('x-lineup-server', 'custom-2');

    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    res.write = (chunk, ...rest) => {
      if (chunk) chunks.push(Buffer.from(chunk));
      return true;
    };
    res.end = (chunk, ...rest) => {
      if (chunk) chunks.push(Buffer.from(chunk));
      const ct = String(res.getHeader('content-type') || '');
      const raw = ct.includes('text/html') ? Buffer.concat(chunks).toString('utf8') : Buffer.concat(chunks).toString('utf8');
      const fixed = ct.includes('text/html') ? fixFragment(raw) : raw;
      if (fixed !== raw && res.getHeader('content-length')) {
        res.setHeader('content-length', Buffer.byteLength(fixed));
      }
      return origEnd(fixed, ...rest);
    };

    res.on('finish', () => {
      // Если ответ — 307 без Location (наблюдали на /), досоздаём заголовок.
      if (res.statusCode >= 300 && res.statusCode < 400 && !res.getHeader('location')) {
        // Location уже не отправить (headers flush), поэтому логируем для diag.
      }
    });

    Promise.resolve(handle(req, res, parse(req.url, true))).catch((err) => {
      console.error('server error', err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('Internal Server Error');
      }
    });
  }).listen(port, () => {
    console.log('> Ready on http://0.0.0.0:' + port);
  });
});