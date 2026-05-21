# Uptime Clanker

Uptime Clanker is a small self-hosted uptime monitor for trusted users. The
initial product scope is intentionally private and narrow: log in, add HTTPS
URLs, check that they return HTTP `200`, track history over time, and alert the
owner when something changes state.

The current repository is in Milestone 6: admin and deployment.

## Project Shape

This is a PNPM TypeScript workspace:

- `apps/web`: Vite React frontend.
- `apps/api`: Fastify JSON API with SQLite persistence and JWT auth.
- `apps/worker`: background worker process foundation.
- `packages/shared`: shared Zod schemas, inferred TypeScript types, and domain
  helpers.
- `packages/storage`: SQLite schema and repository layer shared by the API and
  worker.
- `docs/PRODUCT_REQUIREMENTS.md`: current product requirements.
- `AGENTS.md`: working rules for autonomous agents in this repo.

## Requirements

- Node.js 23 or newer.
- PNPM 9 or newer.

## Setup

Install dependencies:

```sh
pnpm install
```

Create a local environment file:

```sh
cp .env.example .env
```

For local development, change at least:

```sh
JWT_SECRET=use-a-long-random-local-secret
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=use-a-long-local-password
```

The API bootstraps an active admin user from `ADMIN_EMAIL` and `ADMIN_PASSWORD`
when no active admin exists yet. If the configured email already exists but is
disabled or not an admin, startup promotes it to admin, enables it, and resets
the password from `ADMIN_PASSWORD`.

## Development

Start the web app, API, and worker:

```sh
pnpm dev
```

Default local services:

- Web: `http://127.0.0.1:5173`
- API: `http://127.0.0.1:4000`
- API health: `http://127.0.0.1:4000/health`

The local dev server does not require Docker image builds. SQLite data is stored
at `apps/api/.data/uptime-clanker.sqlite` by default. The example
`DATABASE_PATH` is written so both `apps/api` and `apps/worker` resolve the same
database while running through PNPM workspace scripts.

## Validation

Run the full local validation suite:

```sh
pnpm check
```

Individual commands:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Current automated coverage includes:

- Shared monitor state transition tests.
- API login and monitor creation tests using an in-memory SQLite database.
- Admin user-management tests using an in-memory SQLite database.
- Monitor CRUD and check-history tests using an in-memory SQLite database.
- Worker tick tests using an in-memory SQLite database.

## Auth

The API currently uses:

- Email/password login.
- Password hashes generated with Node's `crypto.scrypt`.
- Signed JWT access tokens.
- Bootstrap admin creation from environment variables.

This is intentionally simple for the trusted self-hosted use case, while still
keeping passwords hashed and API calls stateless.

## API Contract

Shared API/domain shapes live in `packages/shared/src`. Zod schemas are the
runtime validation source of truth, and TypeScript types are inferred from those
schemas so frontend and backend code use the same contracts.

## Current Status

Implemented:

- PNPM workspace.
- Vite React app shell.
- Fastify API.
- Shared SQLite schema and repository layer.
- Bootstrap admin.
- JWT login and `/auth/me`.
- Admin user list/create/enable/disable endpoints.
- Basic account panel and admin user-management panel.
- Monitor create/list/edit/pause/resume/delete endpoints.
- Monitor check result persistence and recent check history.
- Worker loop that runs due HTTPS checks and updates monitor status.
- Incident creation and resolution from monitor state transitions.
- Monitor detail API and UI with recent checks, incidents, uptime windows, and
  a response time chart.
- Per-user email, Slack, and Signal notification settings.
- Worker notification dispatch on down/recovered transitions with delivery logs.
- Admin diagnostics for database reachability, worker heartbeat, last check, and
  failed alerts.
- Dockerfile and Docker Compose example for a small self-hosted deployment.
- Lint, format, typecheck, test, and build scripts.

Not implemented yet:

- Instance-level provider settings screens.
- Real-world provider smoke testing for email, Slack, and Signal credentials.

## Notifications

Users can enable alert channels from the authenticated dashboard. The worker
records a delivery row for each channel when a monitor goes down or recovers.
Disabled channels are recorded as skipped so owners and admins can see why an
alert did not go out.

Users can also send a test notification for email, Slack, or Signal from the
same settings panel. Test attempts are recorded in the delivery log with the
`test` event type and no monitor or incident attached.

Provider configuration:

- Email uses SMTP from `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`,
  `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM`.
- Slack uses each user's incoming webhook URL.
- Signal uses a self-hosted `signal-cli` REST wrapper. For
  `bbernhard/signal-cli-rest-api`, run the API and set `SIGNAL_ENDPOINT` to its
  `/v2/send` URL, for example `http://signal-api:8080/v2/send`.
  `SIGNAL_FROM_NUMBER` should be the registered or linked sender phone number
  in international format, and each user's Signal recipient should also be in
  international format. `SIGNAL_TOKEN` is optional for deployments fronted by an
  auth proxy.

### Signal Docker Setup

Uptime Clanker does not connect to Signal directly. It sends HTTP requests to a
self-hosted Signal REST service such as
[`bbernhard/signal-cli-rest-api`](https://github.com/bbernhard/signal-cli-rest-api).
The Signal container needs persistent storage for `/home/.local/share/signal-cli`;
that directory stores the linked-device credentials, so keeping it in a volume
means container restarts and image upgrades do not require scanning the QR code
again.

Minimal Compose service:

```yaml
services:
  signal-api:
    image: bbernhard/signal-cli-rest-api:latest
    restart: unless-stopped
    environment:
      MODE: native
    ports:
      - "8080:8080"
    volumes:
      - signal-cli-config:/home/.local/share/signal-cli

volumes:
  signal-cli-config:
```

Start the Signal service, then link it as a secondary Signal device:

```sh
docker compose up -d signal-api
```

Open `http://localhost:8080/v1/qrcodelink?device_name=uptime-clanker` and scan
the QR code from Signal's linked devices screen. Once linked, you can test the
REST API directly:

```sh
curl -X POST -H "Content-Type: application/json" \
  http://localhost:8080/v2/send \
  -d '{"message":"Test via Signal API","number":"+15551234567","recipients":["+15557654321"]}'
```

Then configure Uptime Clanker:

```sh
SIGNAL_ENDPOINT=http://signal-api:8080/v2/send
SIGNAL_FROM_NUMBER=+15551234567
SIGNAL_TOKEN=
```

Use the Compose service hostname, such as `http://signal-api:8080/v2/send`,
when Uptime Clanker and Signal are on the same Docker network. Use a host URL
such as `http://127.0.0.1:8080/v2/send` for local development outside Docker.
Leave `SIGNAL_TOKEN` blank unless you put the Signal REST service behind an auth
proxy that expects `Authorization: Bearer <token>`.

## Deployment

Build and run the production example:

```sh
docker compose up --build
```

Compose starts three services:

- `api` on `http://localhost:4000`.
- `web` on `http://localhost:4173`.
- `worker` sharing the same SQLite volume as the API.

SQLite data is stored in the named `uptime-data` Docker volume at
`/data/uptime-clanker.sqlite` inside the containers. Back up that file or the
volume before upgrades.

See `docs/PRODUCT_REQUIREMENTS.md` for the product plan and milestone sequence.
