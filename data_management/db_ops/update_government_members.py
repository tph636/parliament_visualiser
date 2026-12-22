import datetime
import json

from db_ops.db_util import connectToDb
from db_ops.governments import GOVERNMENTS, parse_date
from db_ops.party_colors import party_color, party_from_group_code


def parse_fi_date(value):
    if not value:
        return None
    day, month, year = value.split(".")
    return datetime.date(int(year), int(month), int(day))


def member_was_minister_during(minister_roles, start, end):
    """True when any minister role overlaps the government period."""
    for role in minister_roles or []:
        role_start = parse_fi_date(role.get("start_date"))
        role_end = parse_fi_date(role.get("end_date"))
        if role_start is None:
            continue
        if role_start < end and (role_end is None or role_end > start):
            return True
    return False


def parse_minister_roles(value):
    """JSONB columns arrive as Python objects from psycopg2, or as strings elsewhere."""
    if not value:
        return []
    if isinstance(value, str):
        return json.loads(value)
    return value


def main(args=None):
    print("Updating government rosters")
    conn, cursor = connectToDb()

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
            image TEXT,
            valihuuto_count INTEGER NOT NULL DEFAULT 0,
            speech_count INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (government_id, person_id)
        )
    """
    )
    cursor.execute("ALTER TABLE government_members ADD COLUMN IF NOT EXISTS valihuuto_count INTEGER NOT NULL DEFAULT 0")
    cursor.execute("ALTER TABLE government_members ADD COLUMN IF NOT EXISTS speech_count INTEGER NOT NULL DEFAULT 0")
    # Columns from the old member-based seating plan; nothing reads them anymore
    cursor.execute("ALTER TABLE government_members DROP COLUMN IF EXISTS seat_number")
    cursor.execute("ALTER TABLE government_members DROP COLUMN IF EXISTS present_at_start")

    today = datetime.date.today()

    for government in GOVERNMENTS:
        slug = government["slug"]
        start = parse_date(government["start_date"])
        end = parse_date(government["end_date"]) or today + datetime.timedelta(days=1)

        cursor.execute("SELECT id FROM governments WHERE slug = %s", (slug,))
        row = cursor.fetchone()
        if row is None:
            print(f"Government {slug} missing from the database, run update_governments first")
            continue
        government_id = row[0]

        # Members whose parliament group membership overlaps the government period
        cursor.execute(
            """
            SELECT person_id, group_code, start_date, end_date
            FROM mp_terms
            WHERE start_date < %s AND (end_date IS NULL OR end_date > %s)
            ORDER BY person_id, start_date
        """,
            (end, start),
        )
        terms_by_member = {}
        for person_id, group_code, term_start, term_end in cursor.fetchall():
            terms_by_member.setdefault(person_id, []).append(
                (term_start, term_end, party_from_group_code(group_code or ""))
            )

        cursor.execute("DELETE FROM government_members WHERE government_id = %s", (government_id,))

        # Names and minister roles come from the member table
        cursor.execute("SELECT person_id, firstname, lastname, minister_roles FROM member_of_parliament")
        members = {row[0]: (row[1], row[2], row[3]) for row in cursor.fetchall()}

        inserted = 0
        for person_id, terms in terms_by_member.items():
            member = members.get(person_id)
            if member is None:
                continue
            firstname, lastname, minister_roles_json = member
            # The latest membership overlapping the government decides the party
            party = sorted(terms, key=lambda t: t[0])[-1][2]

            # Member images are no longer fetched (the new open data API has
            # no picture field); image stays NULL and the frontend renders
            # its placeholder.
            image = None

            cursor.execute(
                """
                INSERT INTO government_members (
                    government_id, person_id, firstname, lastname,
                    party, party_color, minister, image
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (government_id, person_id) DO NOTHING
            """,
                (
                    government_id,
                    person_id,
                    firstname,
                    lastname,
                    party,
                    party_color(party),
                    member_was_minister_during(parse_minister_roles(minister_roles_json), start, end),
                    image,
                ),
            )
            inserted += 1

        print(f"{government['name']}: {inserted} members")

    # Speaker indexes keep the per-member count refresh fast
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS speeches_speaker_gov_idx ON speeches (firstname, lastname, government_id)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS valihuudot_speaker_gov_idx ON valihuudot (firstname, lastname, government_id)"
    )

    # Precomputed counts keep the member list endpoint fast (the API serves
    # them straight from these columns instead of aggregating every request).
    # Counts are matched by person_id where available, with a name-based
    # fallback for historical rows that have no person_id. Roster rows are
    # re-inserted with count 0 above, so the id-based pass sets the count and
    # the fallback pass adds the name-matched remainder.
    cursor.execute(
        """
        UPDATE government_members gm
        SET valihuuto_count = COALESCE(sub.n, 0)
        FROM (
            SELECT government_id, person_id,
                   COUNT(DISTINCT valihuuto) AS n
            FROM valihuudot
            WHERE person_id IS NOT NULL
            GROUP BY government_id, person_id
        ) sub
        WHERE sub.government_id = gm.government_id
          AND sub.person_id = gm.person_id
    """
    )
    cursor.execute(
        """
        UPDATE government_members gm
        SET valihuuto_count = gm.valihuuto_count + COALESCE(sub.n, 0)
        FROM (
            SELECT government_id, firstname, lastname,
                   COUNT(DISTINCT valihuuto) AS n
            FROM valihuudot
            WHERE person_id IS NULL
            GROUP BY government_id, firstname, lastname
        ) sub
        WHERE sub.government_id = gm.government_id
          AND sub.firstname = gm.firstname
          AND sub.lastname = gm.lastname
    """
    )
    cursor.execute(
        """
        UPDATE government_members gm
        SET speech_count = COALESCE(sub.n, 0)
        FROM (
            SELECT government_id, person_id,
                   COUNT(*) AS n
            FROM speeches
            WHERE person_id IS NOT NULL
            GROUP BY government_id, person_id
        ) sub
        WHERE sub.government_id = gm.government_id
          AND sub.person_id = gm.person_id
    """
    )
    cursor.execute(
        """
        UPDATE government_members gm
        SET speech_count = gm.speech_count + COALESCE(sub.n, 0)
        FROM (
            SELECT government_id, firstname, lastname,
                   COUNT(*) AS n
            FROM speeches
            WHERE person_id IS NULL
            GROUP BY government_id, firstname, lastname
        ) sub
        WHERE sub.government_id = gm.government_id
          AND sub.firstname = gm.firstname
          AND sub.lastname = gm.lastname
    """
    )

    conn.commit()
    cursor.close()
    conn.close()


if __name__ == "__main__":
    main()
