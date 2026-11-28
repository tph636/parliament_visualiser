"""Fetch member data for MPs that appear in the seating but are not yet stored.

Keeps the daily cron polite: normally zero new members, so zero requests.
"""

from db_ops.db_util import connectToDb

import db_ops.update_member_of_parliament as update_members


def main(args=None):
    conn, cursor = connectToDb()

    cursor.execute("SELECT heteka_id FROM seating_of_parliament")
    seated = {row[0] for row in cursor.fetchall()}

    cursor.execute("SELECT person_id FROM member_of_parliament")
    existing = {row[0] for row in cursor.fetchall()}

    cursor.close()
    conn.close()

    missing = sorted(seated - existing)

    if not missing:
        print("No new members to fetch")
        return

    print(f"Fetching {len(missing)} new members: {missing}")
    update_members.main(type("Args", (), {"person_ids": missing})())


if __name__ == "__main__":
    main()
