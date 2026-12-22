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
| `backend` | Node 20, Express | REST API under `/api`, serves member images from `/app/assets/images` |
| `data_management` | Python 3.12 | Downloads documents, populates the DB, runs cron |
| `frontend` | React Router v7 (SSR), Vite, Chart.js | react-router framework mode, `ssr: true` |
| `nginx` | nginx:alpine | Production only: proxies `/` to frontend, `/api` and `/images` to backend |

Shared assets (downloaded PTK PDFs and member images) are bind-mounted at
`./shared_assets` — they persist on the host across container rebuilds and are
never re-downloaded.

## Running

```bash
./generate-template-envs.sh                    # prompts for DB credentials, writes env/*.env
docker compose -f compose.dev.yaml up --build -d   # development (vite dev server, HMR)
docker compose -f compose.prod.yaml up --build -d   # production (static build behind nginx)
docker logs -f parliament_visualiser-data_management-1   # follow initial download
```

Development site: `localhost:3001`, API: `localhost:3000`.
First start downloads ~740 PTK documents (2019–now) and takes ~15 minutes;
`docker compose down` keeps the data (only `down -v` wipes it).

## Data pipeline (data_management)

Everything is invoked through `python main.py <command>`; the container's
entrypoint runs the full init on first start, then cron keeps data fresh:
daily 04:00 (`scripts/daily_update.sh`) and Sundays 03:00 (`scripts/weekly_update.sh`),
Europe/Helsinki. Never make scripts non-idempotent — they run daily.

- **Be polite to the Eduskunta API.** `avoindata.eduskunta.fi` JSON requests go
  sequentially with pauses (`update_member_of_parliament` pages the member
  table ~27 requests). PTK documents come from an S3 bucket and use a small
  bounded pool (`download_documents.py`). Images are fetched with a short delay
  by the weekly cron (`download_images`); existing pictures are never
  re-fetched, and pictures marked missing in `shared_assets/images/missing`
  are retried only after 90 days. New MPs are discovered by the weekly full
  member scan (there is no daily new-member check).
- Documents already on disk are never re-downloaded; documents already in
  `processed_documents` are never re-parsed.
- Finished PTK years are never probed again: `download_documents.py` writes a
  `.complete` marker in a year's folder once a past year is confirmed finished
  (genuine 404 + 14-day grace after year end, so late December sessions are
  still caught). Marked years are skipped, so the daily cron probes only the
  current year (~1 request/day). Fresh inits backfill all years — no markers
  exist yet.
- **Välihuudot are linked to speeches** by `python main.py update_valihuuto_links`
  (runs after `update_speeches` in the init and the daily cron): PTK minutes
  record interjections as bracketed remarks inline in the speech they
  interrupted, and the link is recovered from the bracket's character position
  in the document text. The step re-verifies the extracted speeches against
  the database, then replaces the document's `valihuudot` rows with ones
  carrying `speech_id` (and `doc_position`, the order within the speech);
  `speech_id` is NULL for huudot shouted outside any speech.
- The Eduskunta tables API returns columns in varying order — always resolve
  indexes via `columnNames`, never hard-code them.
- The legacy `avoindata.eduskunta.fi` API is expected to be shut down around the
  end of 2026 (Eduskunta is moving to a new open data API). When planning larger
  changes to `data_management`, check the API's status first. A migration means
  rewriting the fetchers in `db_ops/update_member_of_parliament.py` and
  `asset_tools/download_images.py` against the new API — the PTK document
  store, the parsers and everything downstream (schema, backend, frontend)
  stay as they are.

### Governments

Governments and their official term dates are configured in
`data_management/db_ops/governments.py` (`GOVERNMENTS`). Adding a government
there automatically extends document downloads and rosters; you must also add
a seating plan file for it (below). Term intervals are half-open `[start, end)`;
the sitting government has `end_date: None`.

Key tables:
- `governments` — the configured list
- `mp_terms` — MP parliament-group membership periods (parsed from member XML)
- `government_members` — roster per government, including precomputed
  `valihuuto_count` / `speech_count` (the member endpoints read these directly;
  keep them precomputed, do not aggregate 85k speeches per request) and the
  member's official picture name in `image`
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
- Member `image` may be `null` (no official picture) — render a placeholder,
  not a broken image.

## Conventions

- UI copy is Finnish. Keep the existing visual style (Inter, soft violet
  palette, card components); the sidebar menu is 240px wide.
- Commit messages are short, in English, no co-author signatures. Never push.
- Never read, print or commit the files in `env/` (credentials). They are
  gitignored.
