"""Shared helpers for iterating PTK documents and tracking processed files."""

import re

FILENAME_PATTERN = re.compile(r"PTK-(\d+)\+(\d{4})-vp\.pdf")
DATE_PATTERN = re.compile(r"\b(\d{1,2}\.\d{1,2}\.\d{4})\b")


def find_session_date(file_path):
    """First date of the DD.MM.YYYY form in the document (the session date)."""
    import fitz

    doc = fitz.open(file_path)
    try:
        for page in doc:
            match = DATE_PATTERN.search(page.get_text())
            if match:
                return match.group(1)
        return None
    finally:
        doc.close()


def iter_documents(documents_root, years=None):
    """Yield (year, ptk_num, filename, file_path) for every PTK document on disk.

    Only the configured government years are considered. The filename is the
    unique key used in processed_documents.
    """
    import os

    from db_ops.governments import government_years

    if years is None:
        years = set(government_years())

    if not os.path.isdir(documents_root):
        return

    for year_dir in sorted(os.listdir(documents_root)):
        if not year_dir.isdigit() or int(year_dir) not in years:
            continue

        folder = os.path.join(documents_root, str(year_dir))
        if not os.path.isdir(folder):
            continue

        for filename in sorted(os.listdir(folder)):
            match = FILENAME_PATTERN.match(filename)
            if match:
                yield int(year_dir), int(match.group(1)), filename, os.path.join(folder, filename)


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
            processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """
    )


def record_document(cursor, filename, year, ptk_num, session_date, government_id):
    """Insert or update a document's processing bookkeeping."""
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


def document_is_processed(cursor, filename, kind):
    """True when this document was already processed for the given kind."""
    kind = "speeches_processed" if kind == "speeches" else "valihuudot_processed"
    cursor.execute(
        f"SELECT {kind} FROM processed_documents WHERE filename = %s",
        (filename,),
    )
    row = cursor.fetchone()
    return bool(row and row[0])


def mark_document_processed(cursor, filename, kind):
    kind = "speeches_processed" if kind == "speeches" else "valihuudot_processed"
    cursor.execute(
        f"UPDATE processed_documents SET {kind} = TRUE, processed_at = now() WHERE filename = %s",
        (filename,),
    )
