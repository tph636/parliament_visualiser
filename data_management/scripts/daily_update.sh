#!/bin/bash
# Daily data update, run by cron. Fetches new PTK documents, refreshes the
# current seating and rosters, and processes documents not yet in the database.
set -e
cd /app

# Environment prepared by the entrypoint (cron does not inherit the container env)
if [ -f /app/cron.env ]; then
    . /app/cron.env
fi

echo "=== Daily update started: $(date -Is) ==="

python main.py download_documents
python main.py update_seating_of_parliament
python main.py update_seating_plan
python main.py update_new_members
python main.py update_valihuudot
python main.py update_speeches
python main.py update_government_members
python main.py download_images

echo "=== Daily update finished: $(date -Is) ==="
