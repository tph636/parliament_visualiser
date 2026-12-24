#!/bin/bash
# Daily data update, run by cron. Lists the current year's plenary sessions
# from the open data API and fetches any not yet in the database (speeches
# and välihuudot in one pass), then rebuilds the government rosters. New MPs
# are discovered by the weekly member update. Steps fail independently: one
# broken step (e.g. a transient API error) does not skip the rest of the update.
set -e
cd /app

# Environment prepared by the entrypoint (cron does not inherit the container env)
if [ -f /app/cron.env ]; then
    . /app/cron.env
fi

. /app/scripts/update_step.sh

echo "=== Daily update started: $(date -Is) ==="

UPDATE_FAILED=0

update_step update_seating_plan
update_step update_speeches
update_step update_government_members

# Data changed: drop the backend's in-memory cache (best-effort, never fails)
python /app/scripts/invalidate_cache.py

echo "=== Daily update finished: $(date -Is) ==="
exit $UPDATE_FAILED
