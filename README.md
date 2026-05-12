# Nest микросервисы: RabbitMQ + Telegram

Монорепозиторий с микросервисами на **Nest.js**, взаимодействующими через **RabbitMQ**, и отправкой уведомлений через **Telegram Bot API**.

## Сервисы

- `apps/producer` — HTTP API для публикации событий в RabbitMQ (JSON + `messageId`, confirm, ретраи подключения).
- `apps/consumer` — воркер, который читает сообщения из RabbitMQ (ручной `ack`, при сбое обработки — отложенные повторы и DLQ, логирование) и вызывает сервис уведомлений.
- `apps/telegram-notifier` — HTTP API, которое принимает событие и отправляет сообщение в Telegram.

## Быстрый старт (Docker)

1. Скопируйте `.env.example` в `.env` и заполните переменные:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_DEFAULT_CHAT_ID`

2. Запуск:

```bash
docker compose up --build
```

3. Swagger:

- Producer Swagger: `http://localhost:3001/swagger`
- Telegram Notifier Swagger: `http://localhost:3002/swagger`

4. Пример отправки события (Producer):

```bash
curl -X POST 'http://localhost:3001/events' \
  -H 'content-type: application/json' \
  -d '{"type":"demo.event","payload":{"hello":"world"}}'
```

## Локальная разработка (без Docker)

Нужно запустить RabbitMQ (например, через Docker) и затем:

```bash
npm install
npm run -w @app/contracts build
npm run -w @app/rabbitmq build

# 1) telegram-notifier
TELEGRAM_BOT_TOKEN=... TELEGRAM_DEFAULT_CHAT_ID=... npm run -w @app/telegram-notifier start:dev

# 2) consumer
RABBITMQ_URL=amqp://guest:guest@localhost:5672 TELEGRAM_NOTIFIER_BASE_URL=http://localhost:3002 npm run -w @app/consumer start:dev

# 3) producer
RABBITMQ_URL=amqp://guest:guest@localhost:5672 npm run -w @app/producer start:dev
```

## Идемпотентность

- Producer публикует событие с уникальным `id` (UUID) и проставляет `messageId`.
- Consumer содержит demo-реализацию идемпотентности (`IdempotencyStore`) в памяти с TTL.
  Для production рекомендуется вынести хранение в Redis/Postgres.

## Общая информация

Общие контракты событий — пакет `@app/contracts`, работа с брокером — `@app/rabbitmq`; приложения изолированы в `apps/*`.

RabbitMQ Management (логин/пароль из `.env`, по умолчанию `guest` / `guest`): `http://localhost:15672`

## Если что-то не работает

- **`403 Forbidden: the bot can't send messages to the bot`** — в `TELEGRAM_DEFAULT_CHAT_ID` должен быть **числовой `chat.id` пользователя или группы**, а не username бота и не id другого бота. Узнать id: `https://api.telegram.org/bot<TOKEN>/getUpdates` после сообщения боту из своего аккаунта.
- **`ECONNREFUSED` к RabbitMQ в первые секунды после `docker compose up`** — брокер ещё поднимается; producer/consumer сами ретраят подключение, обычно достаточно подождать.
