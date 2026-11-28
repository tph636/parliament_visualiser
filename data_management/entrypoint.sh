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

    echo "Updating governments table..."
    python main.py update_governments

    echo "Loading seating plans..."
    python main.py update_seating_plan

    echo "Downloading parliamentary documents..."
    python main.py download_documents

    echo "Updating Postgres update_seating_of_parliament..."
    python main.py update_seating_of_parliament

    echo "Updating Postgres update_member_of_parliament (full scan)..."
    python main.py update_member_of_parliament

    echo "Updating Postgres update_valihuudot..."
    python main.py update_valihuudot

    echo "Updating Postgres update_speeches..."
    python main.py update_speeches

    echo "Updating Postgres update_government_members..."
    python main.py update_government_members

    echo "Downloading member images..."
    python main.py download_images

    echo "Finished initialization."
else
    echo "Data already initialized. Skipping initialization."
fi

# Start cron (daily document downloads and database updates)
echo "Starting cron..."
cron

exec tail -f /dev/null
