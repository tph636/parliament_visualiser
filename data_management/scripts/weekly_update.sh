#!/bin/bash
# Weekly maintenance, run by cron. Refreshes governments, re-lists all MPs
# from the open data API (one request) and fetches details for active and
# newly discovered members — this is also how newly elected MPs are found.
# Then reloads the seating plans and rebuilds the government rosters.
# Steps fail independently: one broken step does not skip the rest of the update.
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
update_step update_member_of_parliament
update_step update_seating_plan
update_step update_government_members

echo "=== Weekly update finished: $(date -Is) ==="
exit $UPDATE_FAILED
