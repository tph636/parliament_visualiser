"""Bookkeeping helpers for plenary session processing.

Sessions are keyed by a synthetic filename PTK-<num>+<year>-vp.pdf — the same
keys the retired PDF pipeline used, so existing processed_documents rows keep
working unchanged. Sessions now come from api.eduskunta.fi as structured
data; the PDF-era text extraction helpers that lived here are gone.
"""


def session_filename(ptk_num, ptk_year):
    """The processed_documents key for a session, e.g. PTK-30+2025-vp.pdf."""
    return f"PTK-{ptk_num}+{ptk_year}-vp.pdf"


def create_processed_documents_table(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS processed_documents (
            filename TEXT PRIMARY KEY,
            year SMALLINT NOT NULL,
            ptk_num SMALLINT NOT NULL,
            session_date DATE,
            government_id INTEGER,
            speeches_processed BOOLEAN NOT NULL DEFAULT FALSE,
            valihuudot_processed BOOLEAN NOT NULL DEFAULT FALSE,
            valihuudot_linked BOOLEAN NOT NULL DEFAULT FALSE,
            processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """
    )
    cursor.execute(
        "ALTER TABLE processed_documents ADD COLUMN IF NOT EXISTS valihuudot_linked BOOLEAN NOT NULL DEFAULT FALSE"
    )


def record_document(cursor, filename, year, ptk_num, session_date, government_id):
    """Insert or update a session's processing bookkeeping."""
    cursor.execute(
        """
        INSERT INTO processed_documents (
            filename, year, ptk_num, session_date, government_id, processed_at
        )
        VALUES (%s, %s, %s, %s, %s, now())
        ON CONFLICT (filename) DO UPDATE SET
            year = EXCLUDED.year,
            ptk_num = EXCLUDED.ptk_num,
            session_date = EXCLUDED.session_date,
            government_id = EXCLUDED.government_id,
            processed_at = now()
    """,
        (filename, year, ptk_num, session_date, government_id),
    )


def session_is_processed(cursor, filename):
    """True when this session was already fetched and stored."""
    cursor.execute(
        "SELECT speeches_processed FROM processed_documents WHERE filename = %s",
        (filename,),
    )
    row = cursor.fetchone()
    return bool(row and row[0])


def mark_session_processed(cursor, filename):
    """One API pass produces speeches, välihuudot and their links together,
    so all three flags are set in one step."""
    cursor.execute(
        """
        UPDATE processed_documents SET
            speeches_processed = TRUE,
            valihuudot_processed = TRUE,
            valihuudot_linked = TRUE,
            processed_at = now()
        WHERE filename = %s
        """,
        (filename,),
    )
