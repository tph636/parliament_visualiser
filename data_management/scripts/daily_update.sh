#!/bin/bash
# Daily data update, run by cron. Fetches new PTK documents, refreshes the
# seating and rosters, and processes documents not yet in the database.
# Steps fail independently: one broken step (e.g. a transient API error)
# does not skip the rest of the update.
set -e
cd /app

# Environment prepared by the entrypoint (cron does not inherit the container env)
if [ -f /app/cron.env ]; then
    . /app/cron.env
fi

. /app/scripts/update_step.sh

echo "=== Daily update started: $(date -Is) ==="

UPDATE_FAILED=0

update_step download_documents
update_step update_seating_of_parliament
update_step update_seating_plan
update_step update_new_members
update_step update_valihuudot
update_step update_speeches
update_step update_valihuuto_links
update_step update_government_members
update_step download_images

echo "=== Daily update finished: $(date -Is) ==="
exit $UPDATE_FAILED
