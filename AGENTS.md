# AGENTS.md

Guidance for AI coding agents working on this repository.

## Project

Visualization of Finnish Parliament (Eduskunta) data: seating plans, members,
speeches (puheenvuorot) and interjections (välihuudot), organized by government
(hallitus). All data comes from Eduskunta's official open data.

## Architecture

Four services (see `compose.dev.yaml` / `compose.prod.yaml`):

| Service | Stack | Notes |
|---|---|---|
| `postgres` | postgres:16 | Data lives in the `postgres_data` volume |
| `backend` | Node 20, Express | REST API under `/api` (the `/images` route is unused: member images are no longer fetched) |
| `data_management` | Python 3.12 | Fetches sessions and members from api.eduskunta.fi, populates the DB, runs cron |
| `frontend` | React Router v7 (SSR), Vite, Chart.js | react-router framework mode, `ssr: true` |
| `nginx` | nginx:alpine | Production only: proxies `/` to frontend, `/api` and `/images` to backend |

`./shared_assets` is bind-mounted and persists on the host across container
rebuilds. It still holds the old PTK PDFs and member images as an archive;
the pipeline no longer reads or writes them.

## Running

```bash
./generate-template-envs.sh                    # prompts for DB credentials, writes env/*.env
docker compose -f compose.dev.yaml up --build -d   # development (vite dev server, HMR)
docker compose -f compose.prod.yaml up --build -d   # production (static build behind nginx)
docker logs -f parliament_visualiser-data_management-1   # follow initial download
```

Development site: `localhost:3001`, API: `localhost:3000`.
First start backfills all plenary sessions and members from the open data API
(one request per session/member with a 1s pause — allow over an hour);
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
  best-effort from the bracket name (unique names only). Historical rows
  without `person_id` are joined by name as a fallback (backend and the
  roster count queries both do id-first, name-fallback). Välihuudot have no
  entity of their own: they are `[...]` brackets inline in the speech texts,
  extracted with the name-pattern regex and linked to the speech by
  construction (`speech_id` known, `doc_position` = bracket offset in the
  speech text). When the session's record full text is available (newer
  sessions), brackets found there but in no speech text are kept with
  `speech_id` NULL (huudot shouted outside any speech). Older sessions have
  no record full text in the API — only the speech-text välihuudot are kept.
  One pass per session sets all `processed_documents` flags together.
- **Session bookkeeping** lives in `processed_documents`, keyed by the
  synthetic filename `PTK-<num>+<year>-vp.pdf` (same keys the retired PDF
  pipeline used, so existing rows keep working). Daily runs list only the
  current year (plus the previous year during the first 14 days of January,
  for late-published December sessions); a fresh database backfills all
  configured government years. `--years 2019 2023` overrides the year list.
  Note: a few old session records do not exist in the new API at all (e.g.
  PTK 19/2019) — their legacy rows simply stay untouched.
- **Members** — `python main.py update_member_of_parliament`
  (`db_ops/update_member_of_parliament.py`), run **once a month** (first week
  of the month, via `--full` in `weekly_update.sh`): one list request
  (`/api/v1/reference-data/kansanedustajat`, all MPs ever with an `aktiivinen`
  flag) plus detail fetches (`/api/v1/kansanedustajat/{id}`) for active and
  newly discovered members — new MPs appear within a month. Historical members
  already in the DB are left untouched. A fresh database backfills everyone.
  Detail JSON is normalized into the legacy shapes (DD.MM.YYYY date strings in
  jsonb — `update_government_members.py` parses them with `parse_fi_date` —
  legacy jsonb key names, lowercased group codes from the `tunnus` prefix
  before `~`). `--person-ids` refreshes specific members; without `--full`
  only newly discovered members are fetched (manual use).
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
- Member counts come from `government_members`; keep queries fast.
- Member joins use `person_id` where present, with a name-based fallback for
  historical `speeches`/`valihuudot` rows that have no `person_id`.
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

## Conventions

- UI copy is Finnish. Keep the existing visual style (Inter, soft violet
  palette, card components); the sidebar menu is 240px wide.
- Commit messages are short, in English, no co-author signatures. Never push.
- Never read, print or commit the files in `env/` (credentials). They are
  gitignored.
