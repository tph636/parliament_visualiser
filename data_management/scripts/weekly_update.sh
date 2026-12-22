#!/bin/bash
# Weekly maintenance, run by cron. Re-scans the full member table from the
# open data API (a few dozen paged requests) so group memberships, minister
# roles and biographic details stay current — this is also how newly elected
# MPs are discovered. Then rebuilds the government rosters and downloads
# member images (existing pictures are never re-fetched). Steps fail
# independently: one broken step does not skip the rest of the update.
set -e
cd /app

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
update_step download_images

echo "=== Weekly update finished: $(date -Is) ==="
exit $UPDATE_FAILED
