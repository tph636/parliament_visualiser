import datetime

from db_ops.db_util import connectToDb
from db_ops.documents import (
    iter_documents,
    create_processed_documents_table,
    document_is_processed,
    mark_document_processed,
    record_document,
)
from db_ops.extract_speeches import extract_speeches
from db_ops.governments import resolve_government
from db_ops.documents import find_session_date

DOCUMENTS_ROOT = "./assets/documents"


def parse_fi_date(value):
    if not value:
        return None
    day, month, year = value.split(".")
    return datetime.date(int(year), int(month), int(day))


def create_speeches_table(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS speeches (
            id SERIAL PRIMARY KEY,
            timestamp TEXT NOT NULL,
            firstname TEXT NOT NULL,
            lastname TEXT NOT NULL,
            content TEXT NOT NULL,
            date DATE NOT NULL,
            ptk_num SMALLINT NOT NULL,
            ptk_year SMALLINT,
            government_id INTEGER REFERENCES governments(id),
            search_vector tsvector
        )
    """
    )
    cursor.execute("ALTER TABLE speeches ADD COLUMN IF NOT EXISTS ptk_year SMALLINT")
    cursor.execute("ALTER TABLE speeches ADD COLUMN IF NOT EXISTS government_id INTEGER")

    # GIN index for fast full-text search
    cursor.execute(
        """
        CREATE INDEX IF NOT EXISTS speeches_search_idx
        ON speeches
        USING GIN (search_vector);
    """
    )

    # Trigger function for auto-updating search_vector
    cursor.execute(
        """
        CREATE OR REPLACE FUNCTION speeches_search_vector_update()
        RETURNS trigger AS $$
        BEGIN
            NEW.search_vector :=
                to_tsvector('finnish', NEW.content);
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
    """
    )

    cursor.execute("DROP TRIGGER IF EXISTS tsvectorupdate ON speeches")
    cursor.execute(
        """
        CREATE TRIGGER tsvectorupdate
        BEFORE INSERT OR UPDATE ON speeches
        FOR EACH ROW EXECUTE FUNCTION speeches_search_vector_update();
    """
    )


def main(args=None):

    conn, cursor = connectToDb()
    create_speeches_table(cursor)
    create_processed_documents_table(cursor)
    conn.commit()

    count = 0

    for year, ptk_num, filename, file_path in iter_documents(DOCUMENTS_ROOT):
        if document_is_processed(cursor, filename, "speeches"):
            continue

        print(f"Processing: {file_path}")

        try:
            speeches = extract_speeches(file_path)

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

            for speech in speeches:
                cursor.execute(
                    """
                    INSERT INTO speeches (
                        timestamp, firstname, lastname, content, date,
                        ptk_num, ptk_year, government_id
                    )
                    VALUES (%s, %s, %s, %s, to_date(%s, 'DD.MM.YYYY'), %s, %s, %s)
                """,
                    (
                        speech.timestamp,
                        speech.firstname,
                        speech.lastname,
                        speech.content,
                        speech.date,
                        ptk_num,
                        year,
                        government_id,
                    ),
                )
                count += 1

            mark_document_processed(cursor, filename, "speeches")
            conn.commit()

        except Exception as e:
            print(f"Failed to process {file_path}: {e}")
            conn.rollback()

    # Backfill search_vector for any rows inserted before trigger existed
    cursor.execute(
        """
        UPDATE speeches
        SET search_vector = to_tsvector('finnish', content)
        WHERE search_vector IS NULL;
    """
    )
    conn.commit()

    cursor.close()
    conn.close()

    print(f"\nDone! {count} new speeches processed.")


if __name__ == "__main__":
    main()
