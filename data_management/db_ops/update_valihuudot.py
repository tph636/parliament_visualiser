import datetime

from db_ops.db_util import connectToDb
from db_ops.documents import (
    iter_documents,
    create_processed_documents_table,
    document_is_processed,
    mark_document_processed,
    record_document,
)
from db_ops.extract_välihuudot import extract_välihuudot
from db_ops.governments import resolve_government
from db_ops.documents import find_session_date

DOCUMENTS_ROOT = "./assets/documents"


def parse_fi_date(value):
    if not value:
        return None
    day, month, year = value.split(".")
    return datetime.date(int(year), int(month), int(day))


def create_valihuudot_table(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS valihuudot (
            firstname TEXT NOT NULL,
            lastname TEXT NOT NULL,
            valihuuto TEXT NOT NULL,
            ptk_num SMALLINT NOT NULL,
            ptk_year SMALLINT,
            date DATE NOT NULL,
            huuto_num SMALLINT NOT NULL,
            government_id INTEGER REFERENCES governments(id),
            PRIMARY KEY (firstname, lastname, valihuuto, date, huuto_num)
        )
    """
    )
    cursor.execute("ALTER TABLE valihuudot ADD COLUMN IF NOT EXISTS ptk_year SMALLINT")
    cursor.execute("ALTER TABLE valihuudot ADD COLUMN IF NOT EXISTS government_id INTEGER")
    # Filled in by update_valihuuto_links once the document's speeches exist
    cursor.execute("ALTER TABLE valihuudot ADD COLUMN IF NOT EXISTS speech_id INTEGER")
    cursor.execute("ALTER TABLE valihuudot ADD COLUMN IF NOT EXISTS doc_position INTEGER")


def main(args=None):

    conn, cursor = connectToDb()
    create_valihuudot_table(cursor)
    create_processed_documents_table(cursor)
    conn.commit()

    count = 0

    for year, ptk_num, filename, file_path in iter_documents(DOCUMENTS_ROOT):
        if document_is_processed(cursor, filename, "valihuudot"):
            continue

        print(f"Processing: {file_path}")

        try:
            välihuudot = extract_välihuudot(file_path)

            session_date = parse_fi_date(find_session_date(file_path))
            government = resolve_government(session_date) if session_date else None
            government_id = None
            if government:
                cursor.execute(
                    "SELECT id FROM governments WHERE slug = %s", (government["slug"],)
                )
                row = cursor.fetchone()
                government_id = row[0] if row else None

            record_document(cursor, filename, year, ptk_num, session_date, government_id)

            for huuto in välihuudot:
                cursor.execute(
                    """
                    INSERT INTO valihuudot (
                        firstname, lastname, valihuuto,
                        ptk_num, ptk_year, date, huuto_num, government_id
                    )
                    VALUES (%s, %s, %s, %s, %s, to_date(%s, 'DD.MM.YYYY'), %s, %s)
                    ON CONFLICT (firstname, lastname, valihuuto, date, huuto_num) DO NOTHING
                """,
                    (
                        huuto.firstName,
                        huuto.lastName,
                        huuto.huuto,
                        ptk_num,
                        year,
                        huuto.date,
                        huuto.huutoNum,
                        government_id,
                    ),
                )
                count += 1

            mark_document_processed(cursor, filename, "valihuudot")
            conn.commit()

        except Exception as e:
            print(f"Failed to process {file_path}: {e}")
            conn.rollback()

    conn.commit()
    cursor.close()
    conn.close()

    print(f"\nDone! {count} new välihuudot processed.")


if __name__ == "__main__":
    main()
