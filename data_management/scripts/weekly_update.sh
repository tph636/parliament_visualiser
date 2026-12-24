#!/bin/bash
# Weekly maintenance, run by cron. Refreshes governments, reloads the seating
# plans and rebuilds the government rosters (all local/DB work, no API calls).
# Member data is fetched once a month instead: in the first week of the month
# the member update runs (one search request returns every member with full
# details, which is also how newly elected MPs are found). Steps fail
# independently: one broken step does not skip the rest of the update.
set -e
cd /app

# Environment prepared by the entrypoint (cron does not inherit the container env)
if [ -f /app/cron.env ]; then
    . /app/cron.env
fi

. /app/scripts/update_step.sh

echo "=== Weekly update started: $(date -Is) ==="

UPDATE_FAILED=0

update_step update_governments
if (( 10#$(date +%d) <= 7 )); then
    update_step update_member_of_parliament
fi
update_step update_seating_plan
update_step update_government_members

# Data changed: drop the backend's in-memory cache (best-effort, never fails)
python /app/scripts/invalidate_cache.py

echo "=== Weekly update finished: $(date -Is) ==="
exit $UPDATE_FAILED
