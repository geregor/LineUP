# LineUP Backend (Stage 3)

## Требования

- Node.js (у вас уже стоит)
- PostgreSQL (локально) или Docker

## Быстрый старт (Docker Postgres)

1) Скопируйте переменные окружения:

```bash
# PowerShell
Copy-Item .env.example .env

# bash
# cp .env.example .env
```

2) Поднимите Postgres:

```bash
docker compose up -d
```

3) Сгенерируйте Prisma Client и примените миграции:

```bash
npm run prisma:generate
npm run prisma:migrate
```

4) Запустите сервер:

```bash
npm run start:dev
```

API будет доступен на `http://localhost:3001/api/v1`.

