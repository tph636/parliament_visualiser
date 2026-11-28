"""Link välihuudot to the speeches they were shouted over.

PTK documents record interjections as bracketed remarks inline in the speech
they interrupted, so the link is recovered from the bracket's character
position relative to the speech spans in the document text.

The step runs only for documents already processed by both update_valihuudot
and update_speeches. For each one it re-reads the PDF, verifies the extracted
speeches still match the ones in the database (they were inserted in document
order), then replaces the document's välihuudot rows with freshly extracted
ones carrying speech_id. Per-document commits and the valihuudot_linked flag
in processed_documents make the step idempotent and resumable.

Välihuudot shouted outside any speech (for example during the chair's
remarks) get speech_id NULL and are kept as such.
"""

from db_ops.db_util import connectToDb
from db_ops.documents import (
    iter_documents,
    create_processed_documents_table,
    document_full_text,
)
from db_ops.extract_speeches import parse_speeches
from db_ops.extract_välihuudot import parse_välihuudot

DOCUMENTS_ROOT = "./assets/documents"


def create_link_schema(cursor):
    # speech_id points at the speech the välihuuto interrupted; doc_position
    # is the bracket's character position in the document text, giving the
    # order of välihuudot within one speech.
    cursor.execute("ALTER TABLE valihuudot ADD COLUMN IF NOT EXISTS speech_id INTEGER")
    cursor.execute("ALTER TABLE valihuudot ADD COLUMN IF NOT EXISTS doc_position INTEGER")
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS valihuudot_speech_idx ON valihuudot (speech_id)"
    )


def link_to_speeches(välihuudot, speeches):
    """Set speech_index on each välihuuto: the index of the speech whose
    character span contains the välihuuto's bracket, or None."""
    for huuto in välihuudot:
        huuto.speech_index = None
        for index, speech in enumerate(speeches):
            if speech.start is not None and speech.start <= huuto.position < speech.end:
                huuto.speech_index = index
                break
    return välihuudot


def speeches_match(db_rows, speeches):
    """True when the extracted speeches match the database rows (same order,
    same timestamp and speaker). update_speeches inserts in document order,
    so on a match the k-th extracted speech is the k-th database row."""
    if len(db_rows) != len(speeches):
        return False
    return all(
        db_row[1] == speech.timestamp
        and db_row[2] == speech.firstname
        and db_row[3] == speech.lastname
        for db_row, speech in zip(db_rows, speeches)
    )


def main(args=None):
    conn, cursor = connectToDb()
    create_processed_documents_table(cursor)
    create_link_schema(cursor)
    conn.commit()

    documents_linked = 0
    valihuudot_linked = 0

    for year, ptk_num, filename, file_path in iter_documents(DOCUMENTS_ROOT):
        cursor.execute(
            """
            SELECT speeches_processed, valihuudot_processed, valihuudot_linked, government_id
            FROM processed_documents
            WHERE filename = %s
        """,
            (filename,),
        )
        row = cursor.fetchone()
        if row is None or not (row[0] and row[1]) or row[2]:
            continue

        government_id = row[3]

        print(f"Linking: {file_path}")

        try:
            full_text, first_date = document_full_text(file_path)
            speeches = parse_speeches(full_text, first_date)
            välihuudot = link_to_speeches(
                parse_välihuudot(full_text, first_date), speeches
            )

            cursor.execute(
                """
                SELECT id, timestamp, firstname, lastname
                FROM speeches
                WHERE ptk_num = %s AND ptk_year = %s
                ORDER BY id
            """,
                (ptk_num, year),
            )
            db_speeches = cursor.fetchall()

            if not speeches_match(db_speeches, speeches):
                print(
                    f"Speeches in the database do not match extraction for {filename}; "
                    "leaving the document unlinked"
                )
                continue

            speech_ids = [db_speech[0] for db_speech in db_speeches]

            # Replace the document's välihuudot with rows carrying speech_id.
            cursor.execute(
                "DELETE FROM valihuudot WHERE ptk_num = %s AND ptk_year = %s",
                (ptk_num, year),
            )
            for huuto in välihuudot:
                speech_id = (
                    speech_ids[huuto.speech_index]
                    if huuto.speech_index is not None
                    else None
                )
                cursor.execute(
                    """
                    INSERT INTO valihuudot (
                        firstname, lastname, valihuuto, ptk_num, ptk_year,
                        date, huuto_num, government_id, speech_id, doc_position
                    )
                    VALUES (%s, %s, %s, %s, %s, to_date(%s, 'DD.MM.YYYY'), %s, %s, %s, %s)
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
                        speech_id,
                        huuto.position,
                    ),
                )
                if speech_id is not None:
                    valihuudot_linked += 1

            cursor.execute(
                """
                UPDATE processed_documents
                SET valihuudot_linked = TRUE, processed_at = now()
                WHERE filename = %s
            """,
                (filename,),
            )
            conn.commit()
            documents_linked += 1
            print(
                f"  {len(välihuudot)} välihuudot, "
                f"{sum(1 for h in välihuudot if h.speech_index is not None)} linked to speeches"
            )

        except Exception as e:
            print(f"Failed to link {file_path}: {e}")
            conn.rollback()

    cursor.close()
    conn.close()

    print(f"\nDone! {documents_linked} documents linked, {valihuudot_linked} välihuudot linked to speeches.")


if __name__ == "__main__":
    main()
