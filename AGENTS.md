# AGENTS.md

Guidance for AI coding agents working on this repository.

## Project

Visualization of Finnish Parliament (Eduskunta) data: seating plans, members,
speeches (puheenvuorot) and interjections (välihuudot), organized by government
(hallitus). All data comes from Eduskunta's official open data.

## Architecture

Four services (see `compose.dev.yaml` / `compose.prod.yaml`; `nginx` is
production only):

| Service | Stack | Notes |
|---|---|---|
| `postgres` | postgres:16 | Data lives in the `postgres_data` volume |
| `backend` | Node 20, Express | REST API under `/api` |
| `data_management` | Python 3.12 | Fetches sessions and members from api.eduskunta.fi, populates the DB, runs cron |
| `frontend` | React Router v7 (SSR), Vite, Chart.js | react-router framework mode, `ssr: true` |
| `nginx` | nginx:alpine | Production only: proxies `/` to frontend, `/api` to backend |

`./shared_assets` still holds the old PTK PDFs and member images as a local
archive; nothing mounts or reads it anymore.

## Running

```bash
./generate-template-envs.sh                    # prompts for DB credentials, writes env/*.env (incl. a shared cache-invalidation token)
docker compose -f compose.dev.yaml up --build -d   # development (vite dev server, HMR)
docker compose -f compose.prod.yaml up --build -d   # production (static build behind nginx)
docker logs -f parliament_visualiser-data_management-1   # follow initial download
```

Development site: `localhost:3001`, API: `localhost:3000`.
First start backfills all plenary sessions and members from the open data API
(members in a single request; one speech search per session with a 1s pause —
allow over an hour);
`docker compose down` keeps the data (only `down -v` wipes it).

## Data pipeline (data_management)

Everything is invoked through `python main.py <command>`; the container's
entrypoint runs the full init on first start, then cron keeps data fresh:
daily 04:00 (`scripts/daily_update.sh`) and Sundays 03:00 (`scripts/weekly_update.sh`),
Europe/Helsinki. Never make scripts non-idempotent — they run daily.

All data comes from **api.eduskunta.fi** (the current Eduskunta open data API;
the legacy avoindata.eduskunta.fi and its S3 document bucket are retired).
No API key is required. OpenAPI spec: `https://api.eduskunta.fi/openapi.json`.

- **Be polite to the API.** Requests go sequentially with a 1s pause
  (`REQUEST_DELAY_SECONDS`). Large search responses arrive as a 302 redirect
  to a presigned URL, which `requests` follows transparently.
- **Sessions, speeches, välihuudot** — `python main.py update_speeches`
  (`db_ops/update_speeches.py`). Plenary sessions are listed via search
  (category `asiakirja`, type `PTK`, filter `valtiopaivavuosi`); each new
  session's speeches come from the structured `puheenvuoro` search (speaker
  with person id, `kellonaika` timestamp, full text). `speeches.person_id`
  is filled from `puhuja.henkilonro`; `valihuudot.person_id` is resolved
  best-effort from the bracket name (unique names only). Rows without
  `person_id` (no `henkilonro` in the API, ambiguous shouter names) are
  excluded from member and party statistics — all joins and count queries
  are person_id-only. Välihuudot have no
  entity of their own: they are `[...]` brackets inline in the speech texts,
  extracted with the name-pattern regex and linked to the speech by
  construction (`speech_id` known, `doc_position` = bracket offset in the
  speech text). Huudot shouted outside any speech are not captured (the
  record full-text fetch was removed). One pass per session sets the single
  `processed_documents.processed` flag.
- **Session bookkeeping** lives in `processed_documents`, keyed by the
  session's API eduskuntatunnus (e.g. `PTK 30/2025 vp`), with one `processed`
  flag. Daily runs list only the
  current year (plus the previous year during the first 14 days of January,
  for late-published December sessions); a fresh database backfills all
  configured government years. `--years 2019 2023` overrides the year list.
  Note: a few old session records do not exist in the new API at all (e.g.
  PTK 19/2019) — their legacy rows simply stay untouched.
- **Members** — `python main.py update_member_of_parliament`
  (`db_ops/update_member_of_parliament.py`), run **once a month** (first week
  of the month, via `weekly_update.sh`): a single search request
  (`POST /api/v1/search`, category `kansanedustaja`, `maxResults` 10000)
  returns every MP ever with full details — the same JSON the detail endpoint
  serves, verified field-for-field — and all members are upserted, so new MPs
  appear within a month. A fresh database backfills everyone with the same
  single request. Detail JSON is normalized into the legacy shapes
  (DD.MM.YYYY date strings in jsonb — `update_government_members.py` parses
  them with `parse_fi_date` — legacy jsonb key names, lowercased group codes
  from the `tunnus` prefix before `~`). `--person-ids` filters the one
  response to specific members (manual use).
- **Member images are no longer fetched.** The new API has no picture field;
  `government_members.image` is always NULL and the frontend renders its
  placeholder. The old images remain in `shared_assets/images` as an archive.
- **Seating plans** are hand-maintained files (below), loaded by
  `update_seating_plan`; governments come from the configured list.

### Governments

Governments and their official term dates are configured in
`data_management/db_ops/governments.py` (`GOVERNMENTS`). Adding a government
there automatically extends session backfill and rosters; you must also add
a seating plan file for it (below). Term intervals are half-open `[start, end)`;
the sitting government has `end_date: None`.

Key tables:
- `governments` — the configured list
- `mp_terms` — MP parliament-group membership periods (from member details)
- `government_members` — roster per government, including precomputed
  `valihuuto_count` / `speech_count` (the member endpoints read these directly;
  keep them precomputed, do not aggregate 85k speeches per request); `image`
  is always NULL (images are no longer fetched)
- `seating_plan_seats` — the hand-maintained seating plans (see below)
- `processed_documents` — incremental processing bookkeeping

The seating plan is hand-maintained, per government: one seat-grid text file
per government in `data_management/seating_plans/<slug>.txt`, shaped like the
chamber on screen (speaker's view: political left appears on the right side of
the screen; the first line is the speaker's seat as a party abbreviation, e.g.
`ps` for Jussi Halla-aho; `-` marks an empty seat). The block structure is validated against
`CHAMBER_ROWS` in `db_ops/update_seating_plan.py`, which mirrors `PLAN` in
`Seatingplan.tsx` — keep the two in sync. `python main.py update_seating_plan`
materializes the files into `seating_plan_seats` (run by entrypoint init and
cron); the backend serves them at `/api/seatingplan` and the frontend renders
them as-is with no per-party derivation. Editing a plan = edit the file and
re-run the command (or wait for the daily cron).

## Government filtering

The selected government is a URL search parameter `?hallitus=<slug>` (absent =
current government). Loaders pass it to the API as `?government=`. When adding
a page or component: read it with `governmentQuery(request)` /
`governmentQueryFromParams(searchParams)` and keep it in links with
`withGovernmentSearch(path, searchParams)` — all three live in `frontend/app/api.ts`.

## Backend

- Endpoints accept `?government=` and default to the current government;
  unknown slug → 404 JSON.
- **Response cache** — `utils/cache.js` keeps an in-memory cache of GET
  `/api` responses, keyed by full URL (so `?government=` variants are
  separate entries; responses carry an `X-Cache: HIT/MISS` header). Speech
  search (`/api/speeches`) is excluded — queries are arbitrary and
  user-specific. Only successful JSON responses are cached; the store is
  capped at 500 entries (oldest evicted). The data pipeline invalidates the
  cache after each update run via `POST /api/cache/clear` (header
  `x-cache-token` must match `CACHE_INVALIDATION_TOKEN` — nginx exposes
  `/api/` publicly in production, hence the token), called from
  `data_management/scripts/invalidate_cache.py` at the end of
  `daily_update.sh`, `weekly_update.sh` and the entrypoint init. The call is
  best-effort: it never fails the update. `CACHE_INVALIDATION_TOKEN` must be
  identical in the backend and datamanagement env files, and
  `INTERNAL_BACKEND_API_URL` must be set in the datamanagement env file
  (`generate-template-envs.sh` generates a shared random token; existing
  deployments must add both variables to their `env/*.env` files manually).
- Member counts come from `government_members`; keep queries fast.
- Member joins and count queries are `person_id`-only; rows without
  `person_id` (speaker without `henkilonro`, ambiguous huudo shouter names)
  are excluded from member and party statistics.
- Tests: `npm test` in `backend/` (Jest + testcontainers, requires a working
  Docker daemon; each suite starts its own postgres:16 container). CI runs them
  on push (`.github/workflows/testing.yml`). `tests/setup.js` defines the test
  schema and sample data — keep it in sync with the real schema.
- `sqlite3` was removed from dependencies as unused; do not add native deps
  without checking they build in node:20-alpine.

## Frontend

- React Router v7 framework mode with SSR. Loaders always execute on the
  server (also for client-side navigations, via single fetch) — they can use
  `process.env.INTERNAL_BACKEND_API_URL`, which is only defined server-side.
  Browser-side code must use `import.meta.env.VITE_BACKEND_API_URL`.
- Loaders must tolerate the API returning non-JSON during the first
  initialization: check `response.ok` and fall back to empty data instead of
  crashing the page.
- Frontend `tsc` is not clean (pre-existing errors in MemberDetails and the
  party charts); `npm run build` is the reliable check, run it after changes.
- Member `image` is always `null` (images are no longer fetched) — render the
  placeholder, not a broken image.

## CI/CD

`.github/workflows/ci.yml` (replaces the old testing.yml):

- **Push/PR to `main`** — runs the backend tests (testcontainers: throwaway
  postgres, never the production DB) and builds the three production images
  (`docker build` only; no containers are started, so CI never fetches from
  the open data API or populates a database).
- **Manual deploy** — Actions tab → CI/CD → Run workflow. The deploy job runs
  only after tests and builds pass, SSHes to the Hetzner VM, aborts if the
  postgres volume is missing (a fresh data_management container would
  otherwise backfill everything from the API), then `git pull --ff-only` +
  `docker compose -f compose.prod.yaml up --build -d` and health-checks nginx.
  Restarting data_management does not refetch: the entrypoint skips init when
  the DB is already initialized.
- Required GitHub secrets: `HETZNER_HOST`, `HETZNER_USER`, `HETZNER_SSH_KEY`
  (optional `HETZNER_PORT`, default 22); optional variable `DEPLOY_PATH`
  (default `/root/parliament_visualiser`). The VM needs the repo cloned at
  DEPLOY_PATH (branch `main`, clean, `env/*.prod.env` present) and the
  matching public key in the SSH user's `authorized_keys`.

## Conventions

- UI copy is Finnish. Keep the existing visual style (Inter, warm neutral
  grays — `#dcdad6`/`#e9e7e3` surfaces, white cards, dark purple header
  `rgb(55,49,81)`); the sidebar menu is 240px wide.
- Commit messages are short, in English, no co-author signatures. Never push.
- Never read, print or commit the files in `env/` (credentials). They are
  gitignored.
