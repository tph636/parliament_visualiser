import datetime
import json
import unicodedata

from db_ops.db_util import connectToDb
from db_ops.governments import GOVERNMENTS, parse_date, current_government
from db_ops.party_colors import party_color, party_from_group_code


def parse_fi_date(value):
    if not value:
        return None
    day, month, year = value.split(".")
    return datetime.date(int(year), int(month), int(day))


def construct_picture_name(person_id, firstname, lastname):
    """Picture names follow the official attachment pattern:
    Lastname-Firstname-web-<heteka id>.jpg, transliterated to ASCII.
    """
    def ascii_fold(name):
        decomposed = unicodedata.normalize("NFD", name)
        without_marks = "".join(c for c in decomposed if not unicodedata.combining(c))
        return without_marks.replace(" ", "")

    return f"{ascii_fold(lastname)}-{ascii_fold(firstname)}-web-{person_id}.jpg"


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
            seat_number INTEGER,
            image TEXT,
            valihuuto_count INTEGER NOT NULL DEFAULT 0,
            speech_count INTEGER NOT NULL DEFAULT 0,
            present_at_start BOOLEAN NOT NULL DEFAULT FALSE,
            PRIMARY KEY (government_id, person_id)
        )
    """
    )
    cursor.execute("ALTER TABLE government_members ADD COLUMN IF NOT EXISTS valihuuto_count INTEGER NOT NULL DEFAULT 0")
    cursor.execute("ALTER TABLE government_members ADD COLUMN IF NOT EXISTS speech_count INTEGER NOT NULL DEFAULT 0")
    cursor.execute("ALTER TABLE government_members ADD COLUMN IF NOT EXISTS present_at_start BOOLEAN NOT NULL DEFAULT FALSE")

    today = datetime.date.today()
    current = current_government()

    # Current seating (real seat numbers and official pictures) for the
    # sitting government.
    cursor.execute("SELECT heteka_id, seat_number, image FROM seating_of_parliament")
    seating = {row[0]: (row[1], row[2]) for row in cursor.fetchall()}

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
        present_at_start_by_member = {}
        for person_id, group_code, term_start, term_end in cursor.fetchall():
            terms_by_member.setdefault(person_id, []).append(
                (term_start, term_end, party_from_group_code(group_code or ""))
            )
            # In parliament exactly when the government took office
            if term_start <= start and (term_end is None or term_end > start):
                present_at_start_by_member[person_id] = True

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

            is_current = government is current
            seat_number, image = seating.get(person_id, (None, None)) if is_current else (None, None)
            if image is None:
                image = construct_picture_name(person_id, firstname, lastname)

            cursor.execute(
                """
                INSERT INTO government_members (
                    government_id, person_id, firstname, lastname,
                    party, party_color, minister, seat_number, image,
                    present_at_start
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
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
                    seat_number,
                    image,
                    present_at_start_by_member.get(person_id, False),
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
    cursor.execute(
        """
        UPDATE government_members gm
        SET valihuuto_count = COALESCE(sub.n, 0)
        FROM (
            SELECT government_id, firstname, lastname,
                   COUNT(DISTINCT valihuuto) AS n
            FROM valihuudot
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
            SELECT government_id, firstname, lastname,
                   COUNT(*) AS n
            FROM speeches
            GROUP BY government_id, firstname, lastname
        ) sub
        WHERE sub.government_id = gm.government_id
          AND sub.firstname = gm.firstname
          AND sub.lastname = gm.lastname
    """
    )
    cursor.execute("UPDATE government_members SET valihuuto_count = 0 WHERE valihuuto_count IS NULL")
    cursor.execute("UPDATE government_members SET speech_count = 0 WHERE speech_count IS NULL")

    conn.commit()
    cursor.close()
    conn.close()


if __name__ == "__main__":
    main()
