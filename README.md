# LineUP — Персональный планировщик задач

Веб-приложение для интеллектуального планирования задач с автоматическим расписанием, аналитикой и интеграцией Google Calendar.

**Стек:** Next.js 14 · NestJS · PostgreSQL · Prisma · Docker

---

## Что нужно установить

Перед запуском убедись, что на компьютере установлено следующее:

### Node.js (версия 20 или выше)

Скачай с [nodejs.org](https://nodejs.org) и установи. После установки проверь в терминале:

```bash
node --version
```

Должно вывести `v20.x.x` или выше.

### Docker Desktop

Нужен для запуска базы данных PostgreSQL. Скачай с [docker.com/products/docker-desktop](https://www.docker.com/products/docker-desktop/) и установи. После установки **запусти Docker Desktop** — он должен быть открыт во время работы с проектом.

Проверь:

```bash
docker --version
```

---

## Пошаговый запуск

### Шаг 1. Открой папку с проектом в терминале

```bash
cd путь/до/папки/Deeplom
```

### Шаг 2. Создай файлы с настройками

Проект использует `.env` файлы — в них хранятся секретные ключи и адреса. Эти файлы не включены в дистрибутив, поэтому нужно создать их вручную.

**Для бэкенда** — создай файл `backend/.env` со следующим содержимым:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/lineup?schema=public"

NODE_ENV="development"
PORT=3001
API_PREFIX=/api/v1

JWT_ACCESS_SECRET="любая-длинная-случайная-строка-1"
JWT_REFRESH_SECRET="любая-длинная-случайная-строка-2"
JWT_ACCESS_EXPIRES_IN="15m"
JWT_REFRESH_EXPIRES_IN="30d"

FRONTEND_URL="http://localhost:3000"

GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
GOOGLE_CALENDAR_WEBHOOK_URL=

VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_EMAIL=mailto:noreply@lineup.app

SENTRY_DSN=
```

> В `JWT_ACCESS_SECRET` и `JWT_REFRESH_SECRET` напиши любые длинные строки — они нужны для подписи токенов авторизации.

**Для фронтенда** — создай файл `frontend/.env.local` со следующим содержимым:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:3001/api/v1
NEXT_PUBLIC_GOOGLE_CLIENT_ID=
```

### Шаг 2а. Верификация email

При регистрации нужно подтвердить email — без этого войти не получится. В зависимости от настроек есть два варианта как получить ссылку для подтверждения:

---

**Вариант А — без сервиса отправки email (рекомендуется для локальной разработки)**

Если `RESEND_API_KEY` не заполнен, письма не отправляются. Вместо этого ссылка для верификации **печатается в терминале бэкенда**:

```
[DEV] Verification email not sent (no RESEND_API_KEY). Would send to user@email.com: http://localhost:3000/verify-email#token=...
```

Скопируй ссылку из терминала и открой в браузере.

Чтобы не смотреть в терминал, добавь в `backend/.env`:

```env
DEV_EXPOSE_AUTH_LINKS=true
```

Тогда ссылка будет возвращаться прямо в ответе API при регистрации в поле `devVerifyUrl` — удобно, если пользуешься Swagger (`http://localhost:3001/api/v1/docs`) или Postman.

---

**Вариант Б — подключить Resend (реальная отправка email)**

Resend — сервис для отправки email. Зарегистрируйся на [resend.com](https://resend.com), создай API-ключ и вставь его в `backend/.env`:

```env
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxx
```

**Важно:** в бесплатном плане Resend письма приходят **только на email, которым ты зарегистрировался** на resend.com. На другие адреса не дойдут. В продакшене (с подтверждённым доменом) ограничения нет.

---

### Шаг 2б. Настройка Google OAuth (вход через Google и Google Calendar)

Без Google OAuth кнопка «Войти через Google» не будет работать. Если нужна только регистрация по email — этот шаг можно пропустить.

**1. Открой Google Cloud Console**

Перейди на [console.cloud.google.com](https://console.cloud.google.com) и войди в аккаунт Google.

**2. Создай проект**

Нажми на выпадающий список проектов вверху → «Новый проект» → придумай название → «Создать».

**3. Включи нужные API**

В меню слева: «API и сервисы» → «Библиотека». Найди и включи:
- **Google Calendar API**
- **Google People API** (или OpenID Connect — нужен для получения email и имени)

**4. Создай OAuth-клиент**

«API и сервисы» → «Учётные данные» → «Создать учётные данные» → «Идентификатор клиента OAuth».

- Тип приложения: **Веб-приложение**
- Разрешённые источники JavaScript: `http://localhost:3000`
- Разрешённые URI перенаправления:
  ```
  http://localhost:3001/api/v1/integrations/google/callback
  ```

Нажми «Создать». Появятся **Client ID** и **Client Secret**.

**5. Вставь в `.env` файлы**

В `backend/.env`:
```env
GOOGLE_CLIENT_ID="твой-client-id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="твой-client-secret"
```

В `frontend/.env.local`:
```env
NEXT_PUBLIC_GOOGLE_CLIENT_ID="твой-client-id.apps.googleusercontent.com"
```

> **Если Google показывает предупреждение «Приложение не проверено»** при входе — это нормально для локальной разработки. Нажми «Дополнительные параметры» → «Перейти на сайт (небезопасно)».

---

### Шаг 3. Запусти базу данных

```bash
docker compose -f backend/docker-compose.yml up -d
```

Эта команда скачает образ PostgreSQL и запустит его в фоне. Первый раз может занять минуту.

Проверь что база запустилась:

```bash
docker ps
```

В списке должен быть контейнер со статусом `Up`.

### Шаг 4. Установи зависимости

Сначала для бэкенда:

```bash
cd backend
npm install
```

Затем для фронтенда:

```bash
cd ../frontend
npm install
```

### Шаг 5. Создай таблицы в базе данных

```bash
cd ../backend
npx prisma migrate dev
```

Prisma создаст все необходимые таблицы. Если появится вопрос про имя миграции — можно нажать Enter.

### Шаг 6. Запусти приложение

Нужно открыть **два отдельных терминала**.

**Первый терминал — бэкенд:**

```bash
cd backend
npm run start:dev
```

Подожди пока появится строка `Application is running on: http://[::1]:3001`.

**Второй терминал — фронтенд:**

```bash
cd frontend
npm run dev
```

Подожди пока появится строка `Ready in ...ms`.

### Готово

Открой браузер и перейди на [http://localhost:3000](http://localhost:3000)

---

## Остановка

В каждом терминале нажми `Ctrl+C`.

Остановить базу данных:

```bash
docker compose -f backend/docker-compose.yml down
```

---

## Полезное

### Документация API (Swagger)

После запуска бэкенда открой в браузере:

```
http://localhost:3001/api/v1/docs
```

Там можно посмотреть все доступные эндпоинты и протестировать их прямо в браузере.

### Заполнить базу демо-данными

Если хочешь посмотреть как выглядит заполненный аккаунт — выполни из папки `backend`:

```bash
npm run seed:demo
```

Создастся тестовый пользователь с задачами, расписанием и аналитикой. Войти можно сразу без верификации email:

- **Email:** `demo@lineup.local`
- **Пароль:** `DemoPass123!`

### Визуальный просмотр базы данных

```bash
cd backend
npm run prisma:studio
```

Откроется интерфейс на `http://localhost:5555` — можно смотреть и редактировать данные в браузере.

---

## Структура проекта

```
Deeplom/
├── backend/          # NestJS API-сервер (порт 3001)
│   ├── prisma/       # Схема и миграции базы данных
│   └── src/          # Исходный код
├── frontend/         # Next.js приложение (порт 3000)
│   ├── app/          # Страницы
│   ├── components/   # UI-компоненты
│   └── lib/          # API-клиент и утилиты
└── nginx/            # Конфигурация nginx для деплоя
```

---

## Возможные проблемы

**Ошибка подключения к базе данных при запуске бэкенда**
Убедись что Docker Desktop запущен и контейнер работает (`docker ps`). Подожди 10–15 секунд после запуска контейнера и попробуй снова.

**Порт 3000 или 3001 уже занят**
Другое приложение использует этот порт. На Windows найди и останови его:
```bash
netstat -ano | findstr :3000
taskkill /PID <номер_из_предыдущей_команды> /F
```

**`npm install` падает с ошибкой**
Попробуй удалить папку `node_modules` и файл `package-lock.json`, затем запустить `npm install` заново.

**`prisma migrate dev` выдаёт ошибку**
Проверь что в `backend/.env` переменная `DATABASE_URL` указана точно как в шаге 2, и что контейнер с базой данных запущен.

---

Выполнил студент 4 курса Герасименко Егор Михайлович

GitHub: [github.com/geregor](https://github.com/geregor)
