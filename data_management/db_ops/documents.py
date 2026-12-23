"""Bookkeeping helpers for plenary session processing.

Sessions are keyed by their API eduskuntatunnus, e.g. "PTK 30/2025 vp".
One API pass per session produces speeches, välihuudot and their links
together, so a single processed flag covers the whole session.
"""


def session_key(ptk_num, ptk_year):
    """The processed_documents key for a session, e.g. 'PTK 30/2025 vp'."""
    return f"PTK {ptk_num}/{ptk_year} vp"


def create_processed_documents_table(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS processed_documents (
            session_key TEXT PRIMARY KEY,
            year SMALLINT NOT NULL,
            ptk_num SMALLINT NOT NULL,
            session_date DATE,
            government_id INTEGER,
            processed BOOLEAN NOT NULL DEFAULT FALSE,
            processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )


def record_document(cursor, key, year, ptk_num, session_date, government_id):
    """Insert or update a session's bookkeeping row (still unprocessed)."""
    cursor.execute(
        """
        INSERT INTO processed_documents (
            session_key, year, ptk_num, session_date, government_id, processed_at
        )
        VALUES (%s, %s, %s, %s, %s, now())
        ON CONFLICT (session_key) DO UPDATE SET
            year = EXCLUDED.year,
            ptk_num = EXCLUDED.ptk_num,
            session_date = EXCLUDED.session_date,
            government_id = EXCLUDED.government_id,
            processed_at = now()
        """,
        (key, year, ptk_num, session_date, government_id),
    )


def session_is_processed(cursor, key):
    """True when this session was already fetched and stored."""
    cursor.execute(
        "SELECT processed FROM processed_documents WHERE session_key = %s",
        (key,),
    )
    row = cursor.fetchone()
    return bool(row and row[0])


def mark_session_processed(cursor, key):
    """One API pass produces speeches, välihuudot and their links together."""
    cursor.execute(
        """
        UPDATE processed_documents SET processed = TRUE, processed_at = now()
        WHERE session_key = %s
        """,
        (key,),
    )
