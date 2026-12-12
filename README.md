# PulseWatch — API Status Monitor

![CI](https://github.com/manoonh/api-status-monitor/actions/workflows/ci.yml/badge.svg)

Monitor REST API availability and performance from one dashboard. PulseWatch runs scheduled HTTP checks, records response times and failures in SQLite, and turns those records into endpoint health, uptime reports, and response-time charts.

**Built with:** Node.js 24 · TypeScript · Express 5 · React 19 · SQLite · Zod · node-cron

Every displayed metric comes from an actual HTTP check. The included demo endpoints respond over HTTP too.

![PulseWatch dashboard with real monitoring results](screenshots/overview.png)

[Quick start](#quick-start) · [Architecture](#architecture) · [REST API](#rest-api) · [Tests](#tests) · [Screenshots](#screenshots)

## Quick start

Use **Node.js 24 or newer** and npm. SQLite uses Node's built-in `node:sqlite` module; no native npm database build or external database server is required.

```sh
git clone https://github.com/manoonh/api-status-monitor.git
cd api-status-monitor
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:3001**. Express serves the dashboard and API from the same origin.

1. Click **Add endpoint** and enter a name and HTTP(S) health-check URL.
2. Choose the expected status, check interval, timeout, and latency threshold.
3. Use **Check now** for an immediate result, or let the scheduler check automatically.

To explore first, click **Try local demo endpoints** in an empty dashboard. This registers healthy, slow, failing, and intermittent local targets and performs real checks.

Defaults work without configuration. Optionally copy `.env.example` to `.env` to change the server port, database path, or worker count. Run commands from the project directory so database and static-file paths resolve consistently.

### Development

```sh
npm run dev
```

- Dashboard: `http://127.0.0.1:5174`
- Backend: `http://127.0.0.1:3001`
- Vite proxies `/api` requests to the backend. Change `vite.config.ts` if using a different backend port.

## Features

- Endpoint CRUD: name, HTTP(S) URL, method, expected status, interval, timeout, latency threshold, enable/pause.
- Manual and automatic checks with measured response times, request timeouts, network-error classification and persistent history.
- Operational, Degraded, Down, Unknown and a distinct paused presentation.
- Dashboard totals, current health counts, sample-based uptime, average latency, endpoint cards, charts and recent failures.
- Endpoint and UTC date filters, historical pagination, failures-only history, and current-status/search filters.
- Responsive dark/light themes, loading/error states, periodic dashboard refresh and accessible native modal forms.
- Local demo routes with healthy, slow, failing and intermittent **real HTTP responses**.
- A configurable single-process scheduler with bounded concurrency and per-endpoint overlap prevention.

Click **Try local demo endpoints** in an empty dashboard to register four local targets and run checks. These are explicitly labeled demo endpoints; their statuses still come from HTTP responses and stored records. No demo data is added automatically at startup.

## Architecture

```mermaid
flowchart LR
    Dashboard[React dashboard] --> API[Express REST API]
    Cron[Scheduled dispatcher] --> Monitor[Monitoring service]
    API --> Monitor
    Monitor --> Check[HTTP health checker]
    Check --> Targets[Registered endpoints]
    Monitor --> SQLite[(SQLite)]
    SQLite --> API
```

The dashboard polls stored reports every five seconds. Monitoring runs independently on the server, so checks continue when the browser is closed.

```text
src/
├── config/                 # Environment validation and SQLite schema
├── controllers/            # HTTP request/response handling
├── services/
│   ├── endpoint.service.ts # Endpoint rules and current views
│   ├── health-check.service.ts # Fetch, timing and error classification
│   ├── monitor.service.ts  # Overlap prevention, persistence and reporting
│   └── repository.ts      # Parameterized SQL and record mapping
├── routes/                 # REST routes
├── middleware/             # Zod validation and centralized errors
├── types/                  # Shared typed data contracts
├── utils/                  # Errors and elapsed-time measurement
├── jobs/monitoring.job.ts  # Cron-based due-check dispatcher
├── app.ts                  # Dependency composition; testable app factory
└── server.ts               # Startup and graceful shutdown
client/
├── components/             # Form, status badges and SVG response chart
├── hooks/useDashboard.ts   # Polling, cancellation and stale-response protection
├── services/api.ts         # Typed API access and structured errors
├── utils/                  # Display formatting
├── styles/                 # Responsive theme styles
├── App.tsx
└── main.tsx
tests/                      # Vitest unit/integration and Playwright workflows
scripts/dev.mjs             # Cross-platform frontend/backend dev launcher
screenshots/                # Actual checked demo data in desktop/mobile themes
```

The HTTP checker is injected into the monitoring service, so tests can control responses while exercising real controllers, persistence, and statistics. Shared TypeScript contracts keep frontend and backend data consistent; the dashboard imports those types without importing server implementation code.

Key engineering decisions include a bounded scheduler worker pool, shared in-flight promises for overlapping checks, configuration revisions to reject stale current results, and parameterized SQL for reporting over the full matching dataset.

## Environment variables

| Variable            | Default                 | Meaning                                    |
| ------------------- | ----------------------- | ------------------------------------------ |
| `HOST`              | `127.0.0.1`             | Server listen address                      |
| `PORT`              | `3001`                  | HTTP server port                           |
| `DATABASE_PATH`     | `./data/monitor.sqlite` | SQLite file; `:memory:` for isolated tests |
| `CHECK_CONCURRENCY` | `5`                     | Maximum concurrent scheduled checks, 1–20  |
| `MAX_ENDPOINTS`     | `100`                   | Registration limit, 1–1000                 |
| `ENABLE_DEMO`       | `true`                  | Whether local demo routes are available    |

Environment values are validated at startup. Existing process variables take precedence over `.env` values.

This is a local, single-user tool by default. It supports internal/localhost targets intentionally. Before exposing it to other users, add authentication and an explicit target-access policy; the current app is not a public multi-tenant monitoring service.

## Database structure

**`endpoints`** stores UUID, configuration, enabled flag, configuration revision, next due time, and UTC creation/update timestamps.

**`checks`** stores UUID, endpoint reference, the checked configuration snapshot, revision, status, latency, HTTP status or null, success flag, error, and UTC check-start timestamp.

- WAL mode, foreign keys, a busy timeout, and endpoint/time indexes are configured at startup.
- All user-derived query values use bound parameters.
- Endpoint changes increment a revision. Earlier in-flight results remain historical but cannot become the latest status for the updated configuration.
- Deleting an endpoint deletes its associated history through a foreign-key cascade. The UI confirms this explicitly.
- There is no automatic history retention policy; records persist until the corresponding endpoint is deleted. Back up the database if needed, and plan retention for long-running installations.

## Health and reporting semantics

| Status      | Rule                                                                                  |
| ----------- | ------------------------------------------------------------------------------------- |
| Operational | HTTP status matches the configured expected status and latency is within threshold    |
| Degraded    | Expected response is slow, or an unexpected HTTP 2xx/3xx is received                  |
| Down        | Timeout, DNS/network failure, or an unexpected HTTP 4xx/5xx                           |
| Unknown     | No result for the current configuration; paused endpoints also use Unknown internally |

The configured expected code is authoritative. For example, an intentionally expected `404` counts as an available response. Redirects are **not followed**: their actual status is compared with the expectation.

- **Response time** measures elapsed milliseconds until response headers arrive, or until a failed request finishes. Bodies are cancelled because content is not required for this status monitor.
- **Uptime** is successful expected responses / completed checks × 100. A slow expected response remains available. This is a sampled check-success percentage, not a duration-weighted SLA calculation.
- **Average response time** includes checks with an actual HTTP response, including HTTP failures. DNS errors and timeouts have durations in history but are excluded from this average.
- Empty reporting windows show null percentages/averages, rendered as `—`, rather than invented 100% uptime.
- Summary health counts reflect the **current** state of enabled endpoints; date filters apply to historical aggregates, failures, and charts.
- Cards show lifetime uptime for their endpoint; the summary uptime uses the selected report period.
- Charts show up to the latest 300 stored checks in scope, using actual timestamp spacing and endpoint series. Requests with no HTTP response are represented in history/failures rather than latency chart lines.
- Custom date filters use UTC day boundaries; displayed timestamps use the browser's local time zone.

## Scheduling and failure isolation

Node-cron runs a dispatcher once per second. The dispatcher selects enabled endpoints whose `next_check_at` is due, then checks them through a worker pool.

The monitor maintains a map of in-flight promises. Concurrent manual and scheduled requests for the same endpoint share one check and one stored result. Starting a check advances its next due time. A running dispatcher is never overlapped by another tick; queued endpoints are rechecked for enable/due changes before sending requests.

Each endpoint is isolated with its own catch boundary. Network failures become normal stored Down results. An unexpected storage failure is logged and cannot prevent other queued endpoints from being checked. SIGINT/SIGTERM stop scheduling, abort active HTTP requests, settle in-flight work, and close SQLite.

Run one server process per database. Coordination across multiple monitoring processes is outside this project's scope. Under heavy load, due checks may start late; the scheduler does not launch overlapping catch-up requests.

## REST API

Success responses use `{ "data": ... }`. Errors use `{ "error": { "message": "...", "details": [...] } }`. Delete returns `204` without a body.

| Method | Path                       | Purpose                                                          |
| ------ | -------------------------- | ---------------------------------------------------------------- |
| GET    | `/api/endpoints`           | List endpoints with latest current result and lifetime uptime    |
| POST   | `/api/endpoints`           | Create endpoint (`201`)                                          |
| GET    | `/api/endpoints/:id`       | Endpoint detail                                                  |
| PUT    | `/api/endpoints/:id`       | Replace configuration; defaults apply to omitted optional fields |
| DELETE | `/api/endpoints/:id`       | Delete endpoint and history (`204`)                              |
| POST   | `/api/endpoints/:id/check` | Run/coalesce a manual check; allowed while paused                |
| GET    | `/api/monitoring/history`  | Filtered paginated records                                       |
| GET    | `/api/monitoring/stats`    | Current counts and filtered historical aggregates                |
| GET    | `/api/health`              | Service liveness                                                 |

### Endpoint body

```json
{
  "name": "Catalog API",
  "url": "https://example.com/health",
  "method": "GET",
  "expectedStatus": 200,
  "intervalSeconds": 30,
  "timeoutMs": 5000,
  "degradedAfterMs": 1000,
  "enabled": true
}
```

`name` and `url` are required. Defaults match the example. Methods: GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS. Checks use the chosen method on every request; this MVP does not configure request bodies or authentication headers.

Validation: name 1–100 characters; HTTP(S) URL up to 2048 characters without embedded credentials or fragments; expected status 200–599; interval 5–86400 seconds; timeout 100–30000 ms; degraded threshold 1–30000 ms. Unknown body properties are rejected. JSON request bodies are limited to 32 KB.

### Report query parameters

`endpointId` (UUID), `from` / `to` (ISO datetime with offset), `failuresOnly=true|false`, `limit` (1–500, default 50), `offset` (default 0). Reversed dates and invalid query values return `400`. Statistics ignore `failuresOnly` for their uptime denominator; recent failures are always unsuccessful checks.

```text
/api/monitoring/history?endpointId=<uuid>&from=2026-12-12T00:00:00Z&limit=15&offset=0
/api/monitoring/stats?from=2026-12-01T00:00:00Z
```

History returns `{ results, total, limit, offset }`; statistics aggregate all matching records, not just one page. A health-check failure returns a successful API response containing a Down result; it does not masquerade as a failure of the monitor's own HTTP API.

## Tests

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Vitest tests use deterministic injected HTTP responses for success, failure, DNS/refused errors, timeout, timing, validation, CRUD, reporting, scheduler concurrency, revision races, and persistence.

Playwright tests run the built server on port 4180 with an isolated in-memory database. They exercise the browser against actual local HTTP endpoints: CRUD, manual checks, pause/enable, HTTP failures, timeout isolation, filtering, error recovery, theme persistence and responsive layout. Screenshot tests capture real stored results. The command builds first; install Chromium once before running it. On Linux CI use `npx playwright install --with-deps chromium`.

The local verification suite contains **38 Vitest tests and 7 Chromium browser tests**, all passing in the latest complete run. The build checks both backend and frontend TypeScript. [GitHub Actions](https://github.com/manoonh/api-status-monitor/actions/workflows/ci.yml) runs the same checks on pushes and pull requests.

<details>
<summary>Local verification note</summary>

One local Windows browser-test run lost its preview-server connection (`ECONNRESET`, followed by `ECONNREFUSED`). Targeted checks and a subsequent complete run passed; the cause of that process exit was not established. The separately running local application continued performing and storing scheduled checks.

</details>

## Screenshots

Screenshots show actual checks of the included local demo endpoints. Response times and uptime vary between runs.

<details>
<summary>Desktop — dark theme</summary>

![Desktop dark theme](screenshots/desktop-dark.png)

</details>

<details>
<summary>Desktop — light theme</summary>

![Desktop light theme](screenshots/desktop-light.png)

</details>

<details>
<summary>Mobile — dark theme</summary>

<img src="screenshots/mobile-dark.png" alt="PulseWatch mobile dashboard" width="390" />

</details>
