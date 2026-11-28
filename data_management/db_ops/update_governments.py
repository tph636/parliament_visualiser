from db_ops.db_util import connectToDb
from db_ops.governments import GOVERNMENTS, parse_date


def main(args=None):
    print("Updating governments table")
    conn, cursor = connectToDb()

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS governments (
            id SERIAL PRIMARY KEY,
            slug TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            start_date DATE NOT NULL,
            end_date DATE,
            is_current BOOLEAN NOT NULL DEFAULT FALSE
        )
    """
    )

    # Created here (the first init step) so the API serves governments with
    # zero member counts from the start of a cold deployment.
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS government_members (
            government_id INTEGER NOT NULL REFERENCES governments(id) ON DELETE CASCADE,
            person_id INTEGER NOT NULL,
            firstname TEXT NOT NULL,
            lastname TEXT NOT NULL,
            party TEXT NOT NULL,
            party_color TEXT NOT NULL,
            minister BOOLEAN NOT NULL DEFAULT FALSE,
            seat_number INTEGER,
            image TEXT,
            valihuuto_count INTEGER NOT NULL DEFAULT 0,
            speech_count INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (government_id, person_id)
        )
    """
    )

    for government in GOVERNMENTS:
        cursor.execute(
            """
            INSERT INTO governments (slug, name, start_date, end_date, is_current)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (slug) DO UPDATE SET
                name = EXCLUDED.name,
                start_date = EXCLUDED.start_date,
                end_date = EXCLUDED.end_date,
                is_current = EXCLUDED.is_current
        """,
            (
                government["slug"],
                government["name"],
                parse_date(government["start_date"]),
                parse_date(government["end_date"]),
                government["end_date"] is None,
            ),
        )

    conn.commit()
    cursor.close()
    conn.close()
    print(f"Governments table up to date ({len(GOVERNMENTS)} governments)")


if __name__ == "__main__":
    main()
