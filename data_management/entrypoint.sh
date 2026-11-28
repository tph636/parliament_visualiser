#!/bin/bash
set -e

PDF_DIR="/app/assets/documents"
IMG_DIR="/app/assets/images"

# Ensure necessary directories exist
mkdir -p "$PDF_DIR"
mkdir -p "$IMG_DIR"

# Wait for postgres to start
echo "Waiting for postgres to start..."
sleep 10

# Prepare the environment for cron jobs (cron does not inherit the container env)
python -c 'import os, shlex; print("\n".join(f"export {k}={shlex.quote(v)}" for k, v in os.environ.items() if k.startswith("POSTGRES_") or k in ("ENVIRONMENT",)))' > /app/cron.env
chmod 600 /app/cron.env

NEED_INIT=0

# Check for PDFs
if [ -z "$(ls -A $PDF_DIR 2>/dev/null)" ]; then
    NEED_INIT=1
fi

# Check for images
if [ ! -d "$IMG_DIR/high-res" ] || [ -z "$(ls -A $IMG_DIR/high-res 2>/dev/null)" ]; then
    NEED_INIT=1
fi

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
    update_step download_documents
    update_step update_seating_of_parliament
    update_step update_member_of_parliament
    update_step update_valihuudot
    update_step update_speeches
    update_step update_valihuuto_links
    update_step update_government_members
    update_step download_images

    if [ "$UPDATE_FAILED" = "1" ]; then
        echo "!!! Some initialization steps failed; the daily cron will retry them."
    fi

    echo "Finished initialization."
else
    echo "Data already initialized. Skipping initialization."
fi

# Start cron (daily document downloads and database updates)
echo "Starting cron..."
cron

exec tail -f /dev/null
