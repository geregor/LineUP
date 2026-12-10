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

// Статическая vanilla-обёртка для /login: форма без React-гидрации.
// На проде React-гидрация падает (build-level баг образа), поэтому форма
// логина отдаётся как чистый HTML + vanilla JS: сабмит в /auth/login,
// токены в localStorage под теми же ключами, что и AuthStore.
const API_BASE =
  process.env.LINEUP_API_BASE || 'https://lineup-backend-xb5f.onrender.com/api/v1';

function staticLoginHtml() {
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Вход в аккаунт</title>
<meta name="theme-color" content="#5B6CF9"/>
<style>
body{font-family:Montserrat,-apple-system,'Segoe UI',Arial,sans-serif;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f7fb;color:#111827}
.card{background:#fff;border-radius:16px;padding:40px;width:100%;max-width:400px;box-shadow:0 8px 30px rgba(17,24,39,.08)}
h1{font-size:24px;margin:0 0 8px}p.sub{color:#6b7280;margin:0 0 24px;font-size:14px}
label{display:block;font-size:13px;font-weight:500;margin:12px 0 6px}
input{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #d1d5db;border-radius:8px;font-size:14px;font-family:inherit}
input:focus{outline:2px solid #5B6CF9;border-color:#5B6CF9}
button{width:100%;margin-top:20px;padding:12px;background:#5B6CF9;color:#fff;border:none;border-radius:8px;font-size:15px;font-weight:600;font-family:inherit;cursor:pointer}
button:disabled{opacity:.6;cursor:default}
.err{margin-top:14px;color:#b91c1c;font-size:13px;display:none}
.switch{margin-top:18px;font-size:13px;color:#6b7280;text-align:center}
.switch a{color:#5B6CF9}
</style></head><body>
<div class="card"><h1>Добро пожаловать</h1><p class="sub">Войдите в аккаунт LineUP</p>
<form id="f"><label for="e">Почта</label><input id="e" type="email" autocomplete="email" placeholder="you@example.com" required/>
<label for="p">Пароль</label><input id="p" type="password" autocomplete="current-password" placeholder="••••••••" required/>
<div class="err" id="err"></div>
<button id="b" type="submit">Войти</button>
<p class="switch">Нет аккаунта? <a href="/register">Зарегистрироваться</a></p></form></div>
<script>
(function(){var f=document.getElementById('f'),e=document.getElementById('e'),p=document.getElementById('p'),b=document.getElementById('b'),err=document.getElementById('err');
f.addEventListener('submit',function(ev){ev.preventDefault();err.style.display='none';b.disabled=true;b.textContent='Входим...';
fetch('${API_BASE}/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e.value,password:p.value})})
.then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});})
.then(function(x){if(!x.ok)throw new Error((x.j&&x.j.message)||'Не удалось выполнить вход.');
localStorage.setItem('lineup_access_token',x.j.tokens.accessToken);localStorage.setItem('lineup_refresh_token',x.j.tokens.refreshToken);if(x.j.user&&x.j.user.id)localStorage.setItem('lineup_user_id',x.j.user.id);
location.href='/app/dashboard';})
.catch(function(x){err.textContent=x.message||'Не удалось выполнить вход.';err.style.display='block';b.disabled=false;b.textContent='Войти';});});})();
</script></body></html>`;
}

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
    // /login: статическая vanilla-форма (см. staticLoginHtml).
    if (req.url === '/login' || req.url.startsWith('/login?')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(staticLoginHtml());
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