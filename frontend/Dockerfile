FROM node:24-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM deps AS builder
WORKDIR /app
COPY . .

# NEXT_PUBLIC_* переменные подставляются Next.js на этапе сборки и попадают
# прямо в клиентский бандл. Передавать их через runtime environment бесполезно —
# они должны прийти как build-args, иначе в бандл уйдут значения по умолчанию.
# Значения по умолчанию = прод-URL. Render/CI могут переопределить build-arg'ами,
# но без них сборка больше не падает (именно из-за отсутствия arg'ов Render
# держал старый образ: без шрифтов, темы и с пустой формой логина).
ARG NEXT_PUBLIC_API_BASE_URL=https://lineup-backend-xb5f.onrender.com/api/v1
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID=
ARG NEXT_PUBLIC_SENTRY_DSN=
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_GOOGLE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_CLIENT_ID
ENV NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN
ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup -g 1001 -S nodejs && adduser -u 1001 -S nextjs -G nodejs

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
# Оригинальный standalone-сервер храним как server.orig.js: из него читаются
# инлайн-конфиг и litany traced-файлов; рантайм-сервер — наш server.custom.js.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone/server.js ./server.orig.js
# Кастомный сервер: чинит HTML-фрагменты и редирект корня на уровне рантайма.
COPY --chown=nextjs:nodejs server.custom.js ./server.js

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
