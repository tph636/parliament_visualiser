"""Shared helpers for iterating PTK documents and tracking processed files."""

import re

FILENAME_PATTERN = re.compile(r"PTK-(\d+)\+(\d{4})-vp\.pdf")
DATE_PATTERN = re.compile(r"\b(\d{1,2}\.\d{1,2}\.\d{4})\b")


def clean_page_text(text):
    """Strip page furniture (running header and page number) from one page's text."""
    # Header line, possibly line-wrapped: "Pöytäkirja PTK 30/2025 vp"
    text = re.sub(r'Pöytäkirja\s*\n?\s*PTK \d{1,3}/\d{4} vp', ' ', text)
    # Standalone page-number lines (liite numbers like "5.1" keep their dot)
    text = re.sub(r'^\s*\d{1,4}\s*$', ' ', text, flags=re.MULTILINE)
    return text


def document_full_text(file_path):
    """Full text of a PTK document and its session date (the first
    DD.MM.YYYY date in the document).

    Page furniture is removed and hyphenated words split across lines are
    joined, so both the speech and välihuuto extractors see the same text
    and character positions in it are meaningful.
    """
    import fitz

    doc = fitz.open(file_path)
    try:
        first_date = None
        full_text = ""
        for page in doc:
            text = clean_page_text(page.get_text())
            full_text += text
            if first_date is None:
                match = DATE_PATTERN.search(text)
                if match:
                    first_date = match.group(1)
        full_text = re.sub(r'(\w+)-\s+(\w+)', r'\1\2', full_text)
        return full_text, first_date
    finally:
        doc.close()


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
            valihuudot_linked BOOLEAN NOT NULL DEFAULT FALSE,
            processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """
    )
    cursor.execute(
        "ALTER TABLE processed_documents ADD COLUMN IF NOT EXISTS valihuudot_linked BOOLEAN NOT NULL DEFAULT FALSE"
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
