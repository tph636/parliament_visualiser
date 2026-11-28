#!/bin/bash
# Weekly maintenance, run by cron. Re-scans the full member table from the
# open data API (a few dozen paged requests) so group memberships, minister
# roles and biographic details stay current.
set -e
cd /app

if [ -f /app/cron.env ]; then
    . /app/cron.env
fi

echo "=== Weekly update started: $(date -Is) ==="

python main.py update_governments
python main.py update_member_of_parliament
python main.py update_seating_plan

echo "=== Weekly update finished: $(date -Is) ==="
