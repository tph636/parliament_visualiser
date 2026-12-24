#!/bin/bash
set -e

# Wait for postgres to start
echo "Waiting for postgres to start..."
sleep 10

# Prepare the environment for cron jobs (cron does not inherit the container env)
python -c 'import os, shlex; print("\n".join(f"export {k}={shlex.quote(v)}" for k, v in os.environ.items() if k.startswith("POSTGRES_") or k in ("ENVIRONMENT", "CACHE_INVALIDATION_TOKEN", "INTERNAL_BACKEND_API_URL")))' > /app/cron.env
chmod 600 /app/cron.env

NEED_INIT=0

# Check for database tables
TABLE_EXISTS=$(python check_db_initialized.py)
if [ "$TABLE_EXISTS" != "1" ]; then
    NEED_INIT=1
fi

if [ "$NEED_INIT" = "1" ]; then
    echo "Started initialization."

    # Init steps fail independently: a transient API error must not abort the
    # remaining steps or the cron start. The next container restart retries
    # everything still missing (all steps are idempotent/resumable).
    . /app/scripts/update_step.sh
    UPDATE_FAILED=0

    update_step update_governments
    update_step update_seating_plan
    update_step update_member_of_parliament
    update_step update_speeches
    update_step update_government_members

    if [ "$UPDATE_FAILED" = "1" ]; then
        echo "!!! Some initialization steps failed; the daily cron will retry them."
    fi

    # Data changed: drop the backend's in-memory cache (best-effort; the
    # backend may not be up yet on a first start, which is fine — its cache
    # is empty then anyway)
    python /app/scripts/invalidate_cache.py

    echo "Finished initialization."
else
    echo "Data already initialized. Skipping initialization."
fi

# Start cron (daily and weekly data updates from the open data API)
echo "Starting cron..."
cron

exec tail -f /dev/null
