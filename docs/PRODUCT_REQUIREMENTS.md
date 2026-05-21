# Uptime Clanker Product Requirements

## 1. Overview

Uptime Clanker is a small self-hosted uptime monitoring app for trusted users.
It is not intended to be a public SaaS product. The expected deployment model is
one person running an instance on their own server and inviting one or two trusted
people to monitor their own domains from that server.

The initial use case is deliberately narrow:

- Josh hosts an instance of Uptime Clanker.
- Josh's brother has an account on that instance.
- Josh's brother adds his own domains.
- The instance periodically checks those domains over HTTPS.
- Josh's brother can log in and see uptime history, recent checks, and incidents.
- Josh's brother may also host his own instance where Josh has an account.

The product should feel like a private operational dashboard rather than a public
monitoring platform.

## 2. Goals

- Let a small number of trusted users create and manage their own HTTPS uptime
  monitors.
- Check configured HTTPS URLs on a schedule and record whether they returned a
  successful `200` response.
- Track uptime history over time, including recent check results, response time,
  current status, consecutive passes, and time since last incident.
- Create incident records when a monitor goes down and resolve them when it
  recovers.
- Notify users when their own monitor goes down or recovers.
- Provide a simple admin panel for managing users and instance-level settings.
- Be easy to self-host on a small server.
- Keep the architecture small enough that one autonomous coding agent can build
  it incrementally without getting lost in SaaS-scale complexity.

## 3. Non-Goals

The first version will not include:

- Public status pages.
- Public incident pages.
- Public user sign-up for unknown users.
- Billing, plans, quotas, or SaaS account management.
- Multi-tenant organization/workspace hierarchy.
- Multi-region monitoring.
- Ping, TCP port, keyword, heartbeat, SSL expiry, or domain expiry monitors.
- Maintenance windows.
- Browser-based synthetic monitoring.
- Complex escalation policies.
- Mobile apps.
- External probe registration.

These features may be considered later, but they should not shape the initial
architecture beyond leaving reasonable extension points.

## 4. Target Users

### Instance Admin

The person who hosts the app.

Needs:

- Install and run the app on a personal server.
- Create accounts for trusted users.
- Configure global settings such as SMTP, Slack, and Signal integration details.
- View all monitors on the instance.
- Troubleshoot failed checks and failed notifications.
- Disable or delete users if needed.

### Trusted Monitor Owner

A trusted user who has been invited onto the instance.

Needs:

- Log in securely.
- Add a handful of HTTPS domains or URLs.
- See whether each monitor is currently up or down.
- Receive alerts for their own monitors.
- Review uptime history and incidents for their own monitors.
- Manage their own notification preferences.

## 5. Core User Stories

### Authentication

- As an admin, I can create a user account for a trusted person.
- As a user, I can log in with email and password.
- As a user, I can log out.
- As a user, I can reset my password if email sending is configured.
- As an admin, I can disable a user account.

### Monitor Management

- As a user, I can add a monitor for an HTTPS URL.
- As a user, I can name a monitor separately from its URL.
- As a user, I can choose how often the monitor is checked from a small set of
  supported intervals.
- As a user, I can pause and resume a monitor.
- As a user, I can edit or delete my own monitors.
- As an admin, I can view and manage all monitors.

### Uptime Checking

- As the system, I periodically check each active monitor.
- As the system, I consider a check successful only when the HTTPS request
  returns HTTP `200`.
- As the system, I record the check timestamp, status code, response time, and
  error message if applicable.
- As the system, I mark a monitor down after a configurable number of consecutive
  failed checks.
- As the system, I mark a monitor recovered after a configurable number of
  consecutive successful checks.

### Incidents

- As the system, I open an incident when a monitor transitions from up to down.
- As the system, I resolve the open incident when the monitor transitions back
  to up.
- As a user, I can see current open incidents for my monitors.
- As a user, I can see past incidents with start time, end time, and duration.
- As a user, I can add a private note to an incident.

### Metrics And Reports

- As a user, I can see uptime percentage for each monitor over common periods:
  24 hours, 7 days, 30 days, and all time.
- As a user, I can see average response time over recent checks.
- As a user, I can see consecutive successful checks.
- As a user, I can see the time since the last incident.
- As a user, I can view a simple uptime report page for each monitor.
- As a user, I can see a chart of recent response times and up/down checks.

### Notifications

- As a user, I can choose which notification channels are enabled for my account.
- As a user, I can receive email alerts when my monitor goes down or recovers.
- As a user, I can receive Slack alerts when my monitor goes down or recovers.
- As a user, I can receive Signal alerts when my monitor goes down or recovers.
- As the system, I keep a log of notification delivery attempts.
- As the system, I avoid repeatedly spamming the same down alert while an
  incident is already open.

### Admin Panel

- As an admin, I can see instance health: scheduler running, worker running,
  database reachable, and last successful check time.
- As an admin, I can create, disable, and delete users.
- As an admin, I can view all monitors and incidents.
- As an admin, I can configure global notification provider settings.
- As an admin, I can view failed notification deliveries.

## 6. Functional Requirements

### 6.1 Monitor Types

Version 1 supports one monitor type: HTTPS `200` check.

Required fields:

- `name`
- `url`
- `ownerUserId`
- `intervalSeconds`
- `timeoutSeconds`
- `enabled`
- `failureThreshold`
- `recoveryThreshold`

Validation:

- URL must use `https://`.
- URL must be syntactically valid.
- Interval must be selected from allowed values.
- Timeout must be within a safe range.
- Each non-admin user can only access their own monitors.

Suggested initial interval options:

- 60 seconds
- 5 minutes
- 15 minutes
- 30 minutes
- 60 minutes

Suggested defaults:

- Interval: 5 minutes.
- Timeout: 10 seconds.
- Failure threshold: 2 failed checks.
- Recovery threshold: 2 successful checks.

### 6.2 Check Execution

Each check should:

- Use an HTTP client with timeout support.
- Follow redirects only if explicitly enabled later. Initial behavior should not
  follow redirects unless the implementation strongly benefits from doing so.
- Record DNS, connection, timeout, TLS, and non-`200` failures as failed checks.
- Record response time in milliseconds.
- Store a concise error message for failed checks.

The check worker should:

- Find monitors due for checking.
- Avoid running overlapping checks for the same monitor.
- Update each monitor's current status summary.
- Open or resolve incidents based on state transitions.
- Queue notification jobs for state transitions.

### 6.3 Monitor Status States

Monitors should support these statuses:

- `unknown`: Monitor has not been checked yet.
- `up`: Monitor is currently passing.
- `down`: Monitor is currently failing.
- `paused`: Monitor is disabled by the user.

The system may also track transient counters:

- `consecutiveSuccesses`
- `consecutiveFailures`
- `lastCheckedAt`
- `lastStatusCode`
- `lastResponseTimeMs`
- `lastError`

### 6.4 Incident Lifecycle

Incident statuses:

- `open`
- `resolved`

Incident fields:

- `monitorId`
- `ownerUserId`
- `startedAt`
- `resolvedAt`
- `durationSeconds`
- `failureReason`
- `resolutionReason`
- `privateNote`

Rules:

- Only one open incident should exist for a monitor at a time.
- A new incident starts when the monitor status changes from `up` or `unknown`
  to `down`.
- An incident resolves when the monitor status changes from `down` to `up`.
- Deleting a monitor should either soft-delete related incidents or keep them as
  historical records. The first implementation should prefer soft deletion.

### 6.5 Notifications

Supported initial channels:

- Email via SMTP/Nodemailer.
- Slack via incoming webhook URL.
- Signal via a self-hosted integration.

Signal integration should be treated as adapter-based because the exact
deployment method may vary. A likely first implementation is calling a local
`signal-cli-rest-api` endpoint or a configured webhook-style bridge.

Notification events:

- Monitor down.
- Monitor recovered.

Notification delivery records should include:

- `userId`
- `monitorId`
- `incidentId`
- `channel`
- `eventType`
- `status`
- `attemptedAt`
- `deliveredAt`
- `errorMessage`

The first implementation does not need complex retries, but it should record
failures clearly so the admin can diagnose broken notification settings.

### 6.6 Dashboard

The main authenticated dashboard should show:

- A list of the current user's monitors.
- Current status for each monitor.
- Last checked time.
- Last response time.
- Uptime over the last 24 hours and 30 days.
- Open incident indicator.
- Quick actions: view, edit, pause/resume.

For admins, the dashboard may include an all-users summary.

### 6.7 Monitor Detail Page

Each monitor detail page should show:

- Current status.
- URL.
- Check interval.
- Last checked time.
- Consecutive successes or failures.
- Time since last incident.
- Recent check history.
- Response time chart.
- Uptime chart or calendar-style history.
- Open incident, if present.
- Past incidents.

### 6.8 Admin Panel

The admin panel should include:

- User list.
- Create user flow.
- Disable user action.
- All monitors list.
- All incidents list.
- Notification provider configuration.
- Instance diagnostics.

Instance diagnostics should include:

- App version.
- Database status.
- Scheduler status.
- Worker status.
- Last scheduler tick.
- Last completed check.
- Failed notification count over the last 24 hours.

## 7. Data Storage

The database decision is intentionally open.

Candidates:

- PostgreSQL with an ORM such as Drizzle or Prisma.
- A custom key-value store owned by this project or reused from another project.
- SQLite for the smallest self-hosted setup.

The first implementation should isolate persistence behind a small repository or
service layer so the storage backend can be changed without rewriting product
logic.

Initial implementation decision:

- Use SQLite for local development and early self-hosting.
- Keep database access behind repositories/services so SQLite can be swapped for
  another backend later.

The app needs persistence for:

- Users.
- Sessions/accounts.
- Monitors.
- Check results.
- Incidents.
- Notification settings.
- Notification delivery logs.
- Instance settings.

Retention policy:

- Keep raw check results for at least 30 days.
- Keep incident records indefinitely unless manually deleted.
- Longer-term rollups can be added later.

## 8. Suggested Architecture

Initial architecture:

- PNPM workspace with separate apps and shared packages.
- Vite app for the local development UI.
- React frontend for authenticated dashboards and admin screens.
- TypeScript backend API. This may be a separate Node service or integrated with
  the chosen app framework, but local development should not require Docker image
  builds.
- TypeScript shared domain logic.
- Background worker process for running checks.
- Lightweight scheduler for queueing due monitor checks.
- Persistence adapter for storage.
- Notification adapters for email, Slack, and Signal.

Processes:

- `web`: serves the UI and API routes.
- `api`: serves authenticated JSON API routes.
- `worker`: runs due checks and sends notifications.

The worker can start as a simple polling loop. A Redis-backed queue can be added
later if the project outgrows the simple loop.

Suggested workspace layout:

- `apps/web`: Vite React frontend.
- `apps/api`: TypeScript backend API.
- `apps/worker`: TypeScript background worker.
- `packages/shared`: shared schemas, types, and domain helpers.
- `packages/storage`: storage schema and repositories shared by backend
  processes.

## 9. Suggested Tech Stack

Preferred starting point:

- PNPM
- Vite
- React
- TypeScript
- Zod for runtime schema validation and shared API/domain types
- Tailwind CSS
- shadcn/ui or equivalent component primitives
- Hand-rolled username/password auth using Node `crypto.scrypt` password hashing
  and signed JWT access tokens
- Nodemailer for SMTP email
- Slack incoming webhooks
- Signal adapter with configurable backend
- Recharts for charts
- Docker Compose for self-hosted deployment

Open decisions:

- ORM or repository layer details.
- Whether to use Next.js at all. If Next.js conflicts with a fast Vite-based
  development workflow, prefer Vite.
- Whether the worker lives inside the backend process during development or as a
  separate Node process from the start.

## 10. Security Requirements

- Passwords must be hashed with a modern password hashing algorithm.
- Password hashing should use a strong salted KDF such as scrypt, argon2, or
  bcrypt.
- Authentication should use signed JWTs so normal authenticated API calls do not
  require a database-backed session lookup.
- JWT secrets must be provided through environment configuration in production.
- Tokens must include only the minimum required claims, such as user id, email,
  and role.
- Non-admin users must not access other users' monitors, incidents, or
  notification settings.
- Admin routes must require admin privileges.
- Notification secrets must not be exposed to non-admin users.
- Server-side monitor checks should guard against obvious SSRF risks.
- Audit logging should capture admin actions once the admin panel exists.

Initial SSRF protections should include:

- Require `https://` URLs.
- Reject localhost and loopback targets.
- Reject private IP ranges after DNS resolution if practical.
- Apply strict request timeouts.

## 11. Configuration

The app should support environment-based configuration for:

- App URL.
- Session/auth secret.
- Storage backend configuration.
- SMTP host, port, username, password, and from address.
- Slack webhook defaults or per-user webhook support.
- Signal integration endpoint/token.
- Check worker polling interval.

Instance settings stored in the app may include:

- Default monitor interval.
- Default failure threshold.
- Default recovery threshold.
- Whether new user creation is admin-only.

## 12. Deployment Requirements

The first production-ready deployment target is a small self-hosted server.

Required:

- Dockerfile.
- Docker Compose example.
- `.env.example`.
- Health check endpoint.
- Basic backup guidance once storage is chosen.

Nice to have later:

- systemd unit examples.
- Reverse proxy examples for Caddy or Nginx.
- One-command upgrade notes.

## 13. Testing Requirements

Unit tests should cover:

- Monitor state transitions.
- Incident open/resolve logic.
- Uptime calculation.
- URL validation.
- Notification adapter behavior with mocked providers.

Integration tests should cover:

- Creating a user.
- Logging in.
- Creating a monitor.
- Running a check.
- Opening and resolving an incident.

End-to-end tests should eventually cover:

- Admin creates trusted user.
- User logs in and creates monitor.
- User views monitor detail.
- User configures notification channel.

## 14. Milestones

### Milestone 1: Project Foundation

- Create Vite React TypeScript app.
- Add Tailwind and base UI components.
- Add linting, formatting, and test setup.
- Add a fast local dev server that does not require Docker image builds.
- Create and maintain a root `README.md` with setup, development, testing, and
  project status notes.
- Add initial persistence abstraction.

### Milestone 2: Auth And Users

- Add login/logout.
- Add admin user bootstrap.
- Add admin create-user flow.
- Add basic user settings page.

### Milestone 3: HTTPS Monitors

- Add monitor CRUD.
- Add HTTPS URL validation.
- Add worker loop.
- Store check results.
- Show monitor list with current status.

### Milestone 4: Incidents And Metrics

- Add status transition logic.
- Open and resolve incidents.
- Add uptime calculations.
- Add monitor detail page.
- Add response time chart.

### Milestone 5: Notifications

- Add email alerts.
- Add Slack alerts.
- Add Signal adapter.
- Add notification settings.
- Add notification delivery log.

### Milestone 6: Admin And Deployment

- Add admin diagnostics.
- Add all-users monitor view.
- Add Docker Compose production example.
- Add health checks.
- Add setup documentation.

## 15. Future Ideas

These are intentionally outside the first product scope:

- Public status pages.
- Maintenance windows.
- SSL certificate expiry checks.
- Domain expiry checks.
- Keyword monitors.
- Ping monitors.
- TCP port monitors.
- Heartbeat monitors.
- API monitors with assertions.
- Multi-region probes.
- Alert escalation policies.
- Status page subscribers.
- External API for monitor management.

## 16. Product Principle

Uptime Clanker should prefer boring reliability over breadth. The first excellent
version is not a miniature UptimeRobot SaaS clone. It is a private tool that two
trusted people can self-host, use every day, and understand when something goes
wrong.
