# LineUP API Contracts (MVP, Stage 2)

## Правки по методам

- `PATCH /schedule/rebuild` -> `POST /schedule/rebuild`
- Query пишем явно: `GET /schedule?from=...&to=...`
- `GET /tasks/:id` оставляем обязательным
- `GET /time-blocks/:id` можно добавить для симметрии (не обязателен для MVP)

## Базовые соглашения

- Base URL: `/api/v1`
- Auth: `Authorization: Bearer <access_token>`
- Формат дат/времени: ISO 8601 (`2026-03-15T10:00:00Z`)
- Для полей дневных предпочтений используем `HH:mm:ss` (`preferredDayStart`, `preferredDayEnd`)
- Ошибка (общий формат):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request body",
    "details": [
      { "field": "email", "message": "Invalid email format" }
    ]
  }
}
```

---

## 1) POST /auth/register

Request:
```json
{
  "email": "egor@example.com",
  "password": "StrongPass!123",
  "name": "Егор",
  "timezone": "Europe/Moscow"
}
```

Response `201`:
```json
{
  "user": {
    "id": "d8b4fca9-004f-4860-8b97-7f72f4b31bb2",
    "email": "egor@example.com",
    "name": "Егор",
    "timezone": "Europe/Moscow",
    "notificationsEnabled": true,
    "preferredDayStart": null,
    "preferredDayEnd": null,
    "createdAt": "2026-03-15T09:00:00Z",
    "updatedAt": "2026-03-15T09:00:00Z"
  },
  "tokens": {
    "accessToken": "<jwt>",
    "refreshToken": "<jwt>"
  }
}
```

## 2) POST /auth/login

Request:
```json
{
  "email": "egor@example.com",
  "password": "StrongPass!123"
}
```

Response `200`:
```json
{
  "user": {
    "id": "d8b4fca9-004f-4860-8b97-7f72f4b31bb2",
    "email": "egor@example.com",
    "name": "Егор",
    "timezone": "Europe/Moscow"
  },
  "tokens": {
    "accessToken": "<jwt>",
    "refreshToken": "<jwt>"
  }
}
```

## 3) POST /auth/refresh

Request:
```json
{
  "refreshToken": "<jwt>"
}
```

Response `200`:
```json
{
  "tokens": {
    "accessToken": "<new_jwt>",
    "refreshToken": "<new_jwt>"
  }
}
```

## 4) POST /auth/logout

Request:
```json
{
  "refreshToken": "<jwt>"
}
```

Response `200`:
```json
{
  "success": true
}
```

## 5) GET /users/me

Response `200`:
```json
{
  "id": "d8b4fca9-004f-4860-8b97-7f72f4b31bb2",
  "email": "egor@example.com",
  "name": "Егор",
  "timezone": "Europe/Moscow",
  "notificationsEnabled": true,
  "preferredDayStart": "07:00:00",
  "preferredDayEnd": "22:00:00",
  "createdAt": "2026-03-15T09:00:00Z",
  "updatedAt": "2026-03-15T09:00:00Z"
}
```

## 6) PATCH /users/me

Request:
```json
{
  "name": "Егор Герасименко",
  "timezone": "Europe/Moscow",
  "notificationsEnabled": true,
  "preferredDayStart": "07:00:00",
  "preferredDayEnd": "22:00:00"
}
```

Response `200`:
```json
{
  "id": "d8b4fca9-004f-4860-8b97-7f72f4b31bb2",
  "name": "Егор Герасименко",
  "timezone": "Europe/Moscow",
  "notificationsEnabled": true,
  "preferredDayStart": "07:00:00",
  "preferredDayEnd": "22:00:00",
  "updatedAt": "2026-03-15T10:05:00Z"
}
```

## 7) POST /tasks

Request:
```json
{
  "title": "Подготовить слайды",
  "description": "Сделать 12 слайдов к предзащите",
  "deadline": "2026-04-20T18:00:00Z",
  "durationMin": 180,
  "priority": 4,
  "complexity": 3,
  "isSplitAllowed": true
}
```

Response `201`:
```json
{
  "id": "1ec8f894-f0ea-4ef9-b093-5d7dc4a503af",
  "userId": "d8b4fca9-004f-4860-8b97-7f72f4b31bb2",
  "title": "Подготовить слайды",
  "description": "Сделать 12 слайдов к предзащите",
  "deadline": "2026-04-20T18:00:00Z",
  "durationMin": 180,
  "priority": 4,
  "complexity": 3,
  "status": "pending",
  "isSplitAllowed": true,
  "scheduledMinutes": 0,
  "completedAt": null,
  "createdAt": "2026-03-15T10:10:00Z",
  "updatedAt": "2026-03-15T10:10:00Z"
}
```

## 8) GET /tasks

Пример: `GET /tasks?status=pending&from=2026-03-01&to=2026-03-31&page=1&limit=20`

Response `200`:
```json
{
  "items": [
    {
      "id": "1ec8f894-f0ea-4ef9-b093-5d7dc4a503af",
      "title": "Подготовить слайды",
      "deadline": "2026-04-20T18:00:00Z",
      "durationMin": 180,
      "priority": 4,
      "status": "pending"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1
  }
}
```

## 9) GET /tasks/:id

Response `200`:
```json
{
  "id": "1ec8f894-f0ea-4ef9-b093-5d7dc4a503af",
  "userId": "d8b4fca9-004f-4860-8b97-7f72f4b31bb2",
  "title": "Подготовить слайды",
  "description": "Сделать 12 слайдов к предзащите",
  "deadline": "2026-04-20T18:00:00Z",
  "durationMin": 180,
  "priority": 4,
  "complexity": 3,
  "status": "pending",
  "isSplitAllowed": true,
  "scheduledMinutes": 60,
  "completedAt": null,
  "createdAt": "2026-03-15T10:10:00Z",
  "updatedAt": "2026-03-15T10:20:00Z"
}
```

## 10) PATCH /tasks/:id

Request:
```json
{
  "status": "in_progress",
  "priority": 5
}
```

Response `200`:
```json
{
  "id": "1ec8f894-f0ea-4ef9-b093-5d7dc4a503af",
  "status": "in_progress",
  "priority": 5,
  "updatedAt": "2026-03-15T10:30:00Z"
}
```

## 11) DELETE /tasks/:id

Response `200`:
```json
{
  "success": true
}
```

## 12) GET /time-blocks

Пример: `GET /time-blocks?from=2026-03-01&to=2026-03-31&isActive=true`

Response `200`:
```json
{
  "items": [
    {
      "id": "49ee3f69-76d0-4d1d-bef4-38566abf2d84",
      "title": "Учеба",
      "type": "study",
      "startTime": "2026-03-16T08:00:00Z",
      "endTime": "2026-03-16T12:00:00Z",
      "isFixed": true,
      "isActive": true
    }
  ]
}
```

## 13) POST /time-blocks

Request:
```json
{
  "title": "Учеба",
  "description": "Пары в университете",
  "type": "study",
  "startTime": "2026-03-16T08:00:00Z",
  "endTime": "2026-03-16T12:00:00Z",
  "repeatRule": "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
  "isFixed": true,
  "isActive": true
}
```

Response `201`:
```json
{
  "id": "49ee3f69-76d0-4d1d-bef4-38566abf2d84",
  "userId": "d8b4fca9-004f-4860-8b97-7f72f4b31bb2",
  "title": "Учеба",
  "description": "Пары в университете",
  "type": "study",
  "startTime": "2026-03-16T08:00:00Z",
  "endTime": "2026-03-16T12:00:00Z",
  "repeatRule": "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
  "isFixed": true,
  "isActive": true,
  "createdAt": "2026-03-15T10:40:00Z",
  "updatedAt": "2026-03-15T10:40:00Z"
}
```

## 14) PATCH /time-blocks/:id

Request:
```json
{
  "title": "Учеба (обновлено)",
  "isFixed": false,
  "repeatRule": "FREQ=WEEKLY;BYDAY=MO,WE,FR"
}
```

Response `200`:
```json
{
  "id": "49ee3f69-76d0-4d1d-bef4-38566abf2d84",
  "title": "Учеба (обновлено)",
  "isFixed": false,
  "repeatRule": "FREQ=WEEKLY;BYDAY=MO,WE,FR",
  "updatedAt": "2026-03-15T10:50:00Z"
}
```

## 15) DELETE /time-blocks/:id

Response `200`:
```json
{
  "success": true
}
```

## 16) GET /time-blocks/:id (опционально)

Response `200`:
```json
{
  "id": "49ee3f69-76d0-4d1d-bef4-38566abf2d84",
  "userId": "d8b4fca9-004f-4860-8b97-7f72f4b31bb2",
  "title": "Учеба",
  "description": "Пары в университете",
  "type": "study",
  "startTime": "2026-03-16T08:00:00Z",
  "endTime": "2026-03-16T12:00:00Z",
  "repeatRule": "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
  "isFixed": true,
  "isActive": true,
  "createdAt": "2026-03-15T10:40:00Z",
  "updatedAt": "2026-03-15T10:40:00Z"
}
```

## 17) GET /schedule?from=...&to=...

Пример: `GET /schedule?from=2026-03-16T00:00:00Z&to=2026-03-22T23:59:59Z`

Response `200`:
```json
{
  "from": "2026-03-16T00:00:00Z",
  "to": "2026-03-22T23:59:59Z",
  "entries": [
    {
      "id": "cb13ab4e-6ffe-44f0-9bf6-0a8e55317f4d",
      "entryType": "task",
      "taskId": "1ec8f894-f0ea-4ef9-b093-5d7dc4a503af",
      "timeBlockId": null,
      "startTime": "2026-03-16T13:00:00Z",
      "endTime": "2026-03-16T14:00:00Z",
      "status": "planned",
      "source": "system",
      "isLocked": false
    }
  ]
}
```

## 18) POST /schedule/rebuild

Request:
```json
{
  "from": "2026-03-16T00:00:00Z",
  "to": "2026-03-22T23:59:59Z",
  "strategy": "balanced",
  "includeRecommendations": true
}
```

Response `200`:
```json
{
  "rebuildId": "f5b39606-fb79-42cf-ac0f-bec7d6b02132",
  "updatedEntries": 12,
  "skippedTasks": 1,
  "overloadDays": ["2026-03-18"],
  "generatedRecommendations": 3
}
```

## 19) GET /analytics/load

Пример: `GET /analytics/load?period=week&from=2026-03-01&to=2026-03-31`

Response `200`:
```json
{
  "period": "week",
  "items": [
    {
      "periodStart": "2026-03-16",
      "periodEnd": "2026-03-22",
      "totalMinutes": 10080,
      "busyMinutes": 5160,
      "freeMinutes": 4920,
      "taskMinutes": 1260,
      "fixedMinutes": 3900,
      "loadIndex": 51.19,
      "overloadRisk": 0.22
    }
  ]
}
```

Note: `loadIndex` и `overloadRisk` на backend сериализуются из `Decimal` в JSON number.

## 20) GET /recommendations

Response `200`:
```json
{
  "items": [
    {
      "id": "61f00f21-80e7-4cdb-8849-c6e8f98720c0",
      "taskId": "1ec8f894-f0ea-4ef9-b093-5d7dc4a503af",
      "type": "split_task",
      "title": "Разбить задачу на 3 блока",
      "description": "Разбей задачу на 3 сессии по 60 минут",
      "reason": "Высокая длительность при плотном графике",
      "priority": 4,
      "isApplied": false,
      "createdAt": "2026-03-15T11:00:00Z",
      "appliedAt": null
    }
  ]
}
```

## 21) POST /recommendations/:id/apply

Request:
```json
{
  "applyMode": "immediate"
}
```

Response `200`:
```json
{
  "id": "61f00f21-80e7-4cdb-8849-c6e8f98720c0",
  "isApplied": true,
  "appliedAt": "2026-03-15T11:05:00Z",
  "updatedEntries": 3
}
```

## 22) GET /notifications

Пример: `GET /notifications?status=queued&page=1&limit=20`

Response `200`:
```json
{
  "items": [
    {
      "id": "90a59857-708d-4de2-a8a1-c5d6ba2d1278",
      "type": "deadline_reminder",
      "channel": "push",
      "title": "Срок задачи сегодня",
      "message": "До дедлайна задачи осталось 3 часа",
      "status": "sent",
      "relatedTaskId": "1ec8f894-f0ea-4ef9-b093-5d7dc4a503af",
      "relatedRecommendationId": null,
      "scheduledAt": "2026-03-15T08:00:00Z",
      "readAt": null,
      "sentAt": "2026-03-15T08:00:03Z",
      "createdAt": "2026-03-15T07:55:00Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1
  }
}
```

## 23) PATCH /notifications/:id/read

Request:
```json
{
  "readAt": "2026-03-15T12:00:00Z"
}
```

Response `200`:
```json
{
  "id": "90a59857-708d-4de2-a8a1-c5d6ba2d1278",
  "readAt": "2026-03-15T12:00:00Z"
}
```
