"""Fetch speeches and välihuudot from the Eduskunta open data API.

api.eduskunta.fi exposes plenary sessions as structured puheenvuoro (speech)
entities — speaker (with person id), timestamp, full text, session and year —
so no PDF parsing is needed anymore. Välihuudot (interjections) have no entity
of their own: they appear as [...] brackets inline in the record text. This
module fetches each unprocessed session's speeches plus the session record's
full text, extracts the brackets, and links each välihuuto to the speech whose
text contains the same bracket (speech_id is known by construction; brackets
found in the record but in no speech text are kept with speech_id NULL, as
before). All of it happens in one pass per session.

Bookkeeping lives in processed_documents, keyed by the synthetic filename
PTK-<num>+<year>-vp.pdf (the same keys the retired PDF pipeline used, so
existing rows keep working). Daily runs list only the current year — plus the
previous year during the January grace period, since December sessions can be
published late. A fresh database (no processed_documents rows) backfills all
configured government years.
"""

import datetime
import re
import time
import urllib.parse

import requests

from db_ops.db_util import connectToDb
from db_ops.documents import (
    create_processed_documents_table,
    mark_session_processed,
    record_document,
    session_filename,
    session_is_processed,
)
from db_ops.governments import government_years, resolve_government

API_BASE = "https://api.eduskunta.fi/api/v1"
SEARCH_URL = f"{API_BASE}/search"
REQUEST_DELAY_SECONDS = 1.0
SESSION_PAGE_SIZE = 200
SPEECH_PAGE_SIZE = 10000

# December sessions can be published in the first days of January; keep
# listing the previous year until this day of January.
JANUARY_GRACE_DAYS = 14

TUNNUS_PATTERN = re.compile(r"PTK (\d+)/(\d+) vp")
BRACKET_PATTERN = re.compile(r"\[([^\[\]]+)\]", re.DOTALL)
SPEAKER_PATTERN = re.compile(r"^([A-ZÅÄÖ][a-zA-ZäöåÄÖÅ\-]+\s[A-ZÅÄÖ][a-zA-ZäöåÄÖÅ\-]+): (.+)$")


def api_search(category, expression, page_size, fields_exclude=None):
    """Paginate a search request. Large responses arrive as a 302 redirect to
    a presigned URL, which requests follows transparently."""
    results = []
    start = 0
    while True:
        body = {
            "category": category,
            "maxResults": page_size,
            "startFromIndex": start,
            "combinedSearch": False,
            "expression": expression,
        }
        if fields_exclude:
            body["fields"] = {"operation": "exclude", "list": fields_exclude}
        response = requests.post(SEARCH_URL, json=body, timeout=120)
        response.raise_for_status()
        payload = response.json()
        batch = payload.get("results", [])
        results.extend(batch)
        total = payload.get("searchMetadata", {}).get("totalResultCount", 0)
        start += len(batch)
        if not batch or start >= total:
            return results
        time.sleep(REQUEST_DELAY_SECONDS)


def create_tables(cursor):
    """Create/upgrade the speeches and valihuudot tables (idempotent).

    person_id links rows to member_of_parliament. It is NULL for historical
    rows that could not be matched by name — the backend falls back to the
    name join for those.
    """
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
            person_id INTEGER,
            search_vector tsvector
        )
        """
    )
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
            speech_id INTEGER,
            doc_position INTEGER,
            person_id INTEGER,
            PRIMARY KEY (firstname, lastname, valihuuto, date, huuto_num)
        )
        """
    )
    cursor.execute("ALTER TABLE speeches ADD COLUMN IF NOT EXISTS person_id INTEGER")
    cursor.execute("ALTER TABLE valihuudot ADD COLUMN IF NOT EXISTS person_id INTEGER")
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS speeches_person_gov_idx ON speeches (person_id, government_id)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS valihuudot_person_gov_idx ON valihuudot (person_id, government_id)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS speeches_search_idx ON speeches USING GIN (search_vector)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS speeches_speaker_gov_idx ON speeches (firstname, lastname, government_id)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS valihuudot_speaker_gov_idx ON valihuudot (firstname, lastname, government_id)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS valihuudot_speech_idx ON valihuudot (speech_id)"
    )
    cursor.execute(
        """
        CREATE OR REPLACE FUNCTION speeches_search_vector_update()
        RETURNS trigger AS $$
        BEGIN
            NEW.search_vector := to_tsvector('finnish', NEW.content);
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


def build_name_map(cursor):
    """(firstname, lastname) -> person_id for names held by exactly one member.

    Used to attribute välihuudot (whose shouter is only known by bracket
    text) to a person; ambiguous names are left unmapped (person_id NULL).
    """
    cursor.execute("SELECT firstname, lastname, person_id FROM member_of_parliament")
    counts = {}
    ids = {}
    for firstname, lastname, person_id in cursor.fetchall():
        key = (firstname, lastname)
        counts[key] = counts.get(key, 0) + 1
        ids[key] = person_id
    return {key: ids[key] for key in counts if counts[key] == 1}


def list_sessions(year):
    """All PTK session records of a year: (ptk_num, ptk_year, filename, session_date)."""
    expression = {
        "and": [
            {"property": "asiakirjatyyppikoodi", "match": "PTK"},
            {"property": "valtiopaivavuosi", "match": str(year)},
        ]
    }
    results = api_search(
        "asiakirja", expression, SESSION_PAGE_SIZE,
        fields_exclude=["fullText", "fullTextSnippet", "snippet"],
    )
    sessions = []
    for r in results:
        doc = r.get("asiakirja") or {}
        m = TUNNUS_PATTERN.search(doc.get("eduskuntatunnus") or "")
        if not m:
            continue
        ptk_num, ptk_year = int(m.group(1)), int(m.group(2))
        session_date = None
        if doc.get("laadintapvm"):
            session_date = datetime.date.fromisoformat(doc["laadintapvm"])
        sessions.append((ptk_num, ptk_year, session_filename(ptk_num, ptk_year), session_date))
    return sessions


def fetch_speeches(ptk_num, ptk_year):
    """All structured speeches of one session, sorted chronologically."""
    expression = {
        "and": [
            {"property": "valtiopaivavuosi", "match": str(ptk_year)},
            {"property": "taysistuntonumero", "match": str(ptk_num)},
        ]
    }
    results = api_search("puheenvuoro", expression, SPEECH_PAGE_SIZE)
    speeches = [r.get("puheenvuoro") or {} for r in results]
    speeches.sort(key=lambda s: (s.get("aloitushetki") or "", s.get("id") or ""))
    return speeches


def fetch_record_fulltext(tunnus):
    """The session record's full text (carries välihuudot shouted outside
    any speech, which the structured speeches do not include)."""
    url = f"{API_BASE}/asiakirjat/eduskuntatunnus/{urllib.parse.quote(tunnus, safe='')}"
    response = requests.get(url, timeout=120)
    response.raise_for_status()
    for doc in response.json().get("asiakirjat", []):
        if doc.get("asiakirjatyyppikoodi") == "PTK":
            return doc.get("fullText") or "", tunnus
    return "", tunnus


def clean_bracket(bracket):
    """Normalize a bracket's inner text the same way on both sides of the
    linking comparison (hyphenated line breaks, newlines, whitespace)."""
    bracket = re.sub(r"([A-ZÄÖÅ][a-zäöå]*-)\n([A-ZÄÖÅ][a-zäöå]*)", r"\1\2", bracket)
    bracket = re.sub(r"-\n", "", bracket)
    bracket = re.sub(r"\n", " ", bracket)
    return " ".join(bracket.split())


def extract_huudot(text):
    """All [...] brackets in a text: (cleaned bracket, position, [(firstname, lastname, sentence), ...]).

    Brackets that are not 'Name: sentence' (e.g. [Puhemies koputtaa]) yield no
    huudot, exactly as in the retired PDF-era parser.
    """
    found = []
    for match in BRACKET_PATTERN.finditer(text):
        cleaned = clean_bracket(match.group(1))
        speakers = []
        for segment in re.split(r"\s—\s", cleaned):
            m = SPEAKER_PATTERN.match(segment.strip())
            if not m:
                continue
            name, sentence = m.groups()
            name = re.sub(r"\s+", " ", name).strip()
            parts = re.split(r"\s+", name, maxsplit=1)
            if len(parts) == 2:
                speakers.append((parts[0], parts[1], sentence.strip()))
        found.append((cleaned, match.start(), speakers))
    return found


def years_to_list(cursor):
    """Years whose session lists are fetched on this run."""
    cursor.execute("SELECT COUNT(*) FROM processed_documents")
    if cursor.fetchone()[0] == 0:
        return sorted(government_years())  # fresh database: backfill everything
    today = datetime.date.today()
    years = {today.year}
    if today.month == 1 and today.day <= JANUARY_GRACE_DAYS:
        years.add(today.year - 1)
    configured = government_years()
    return sorted(y for y in years if y in configured)


def process_session(cursor, ptk_num, ptk_year, filename, session_date, tunnus, name_map):
    """Fetch and store one session: speeches, välihuudot, and their links.

    Välihuudot are extracted from the structured speech texts (a bracket inside
    a speech's text interrupted that speech, so speech_id is known by
    construction and doc_position is the bracket's offset in the speech text).
    When the session's record full text is available (newer sessions), brackets
    found there but in no speech text are kept too, with speech_id NULL —
    huudot shouted outside any speech, as in the PDF era.
    """
    speeches = fetch_speeches(ptk_num, ptk_year)
    fulltext, _ = fetch_record_fulltext(tunnus)

    government = resolve_government(session_date) if session_date else None
    government_id = None
    if government:
        cursor.execute("SELECT id FROM governments WHERE slug = %s", (government["slug"],))
        row = cursor.fetchone()
        government_id = row[0] if row else None

    record_document(cursor, filename, ptk_year, ptk_num, session_date, government_id)

    huuto_counts = {}
    speech_count = 0
    huuto_count = 0
    seen_brackets = set()

    def insert_huuto(firstname, lastname, sentence, speech_id, position):
        nonlocal huuto_count
        key = (firstname, lastname, sentence)
        huuto_counts[key] = huuto_counts.get(key, 0) + 1
        cursor.execute(
            """
            INSERT INTO valihuudot (
                firstname, lastname, valihuuto, ptk_num, ptk_year, date,
                huuto_num, government_id, speech_id, doc_position, person_id
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (firstname, lastname, valihuuto, date, huuto_num) DO NOTHING
            """,
            (
                firstname,
                lastname,
                sentence,
                ptk_num,
                ptk_year,
                session_date,
                huuto_counts[key],
                government_id,
                speech_id,
                position,
                name_map.get((firstname, lastname)),
            ),
        )
        huuto_count += 1

    for s in speeches:
        puhuja = s.get("puhuja") or {}
        firstname = (puhuja.get("etunimi") or "").strip()
        lastname = (puhuja.get("sukunimi") or "").strip()
        if not firstname and not lastname:
            continue
        content = " ".join((s.get("puheenvuoro") or "").split())
        cursor.execute(
            """
            INSERT INTO speeches (
                timestamp, firstname, lastname, content, date,
                ptk_num, ptk_year, government_id, person_id
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (
                s.get("kellonaika") or "",
                firstname,
                lastname,
                content,
                session_date,
                ptk_num,
                ptk_year,
                government_id,
                int(puhuja["henkilonro"]) if puhuja.get("henkilonro") else None,
            ),
        )
        speech_id = cursor.fetchone()[0]
        speech_count += 1
        for cleaned, position, speakers in extract_huudot(content):
            seen_brackets.add(cleaned)
            for ef, el, sentence in speakers:
                insert_huuto(ef, el, sentence, speech_id, position)

    # Record-text brackets not inside any speech: shouted outside speeches.
    # Older sessions have no record full text in the API; then this adds nothing.
    if fulltext:
        for cleaned, position, speakers in extract_huudot(fulltext):
            if cleaned in seen_brackets:
                continue
            for ef, el, sentence in speakers:
                insert_huuto(ef, el, sentence, None, position)

    mark_session_processed(cursor, filename)
    print(f"  {speech_count} speeches, {huuto_count} välihuudot")
    return speech_count


def main(args=None):
    conn, cursor = connectToDb()
    create_processed_documents_table(cursor)
    create_tables(cursor)
    name_map = build_name_map(cursor)
    conn.commit()

    years = getattr(args, "years", None) or years_to_list(cursor)
    processed = 0
    for year in years:
        for ptk_num, ptk_year, filename, session_date in list_sessions(year):
            if session_is_processed(cursor, filename):
                continue
            tunnus = f"PTK {ptk_num}/{ptk_year} vp"
            print(f"Processing: {filename}")
            try:
                speech_count = process_session(
                    cursor, ptk_num, ptk_year, filename, session_date, tunnus, name_map
                )
                # A recent session with no speeches yet may simply not be
                # indexed; roll back so the next run retries it. Older
                # 0-speech sessions are genuinely procedural and get marked.
                if (
                    speech_count == 0
                    and session_date
                    and (datetime.date.today() - session_date).days < JANUARY_GRACE_DAYS
                ):
                    conn.rollback()
                    print("  0 speeches for a recent session; retrying on the next run")
                    continue
                conn.commit()
                processed += 1
            except Exception as e:
                conn.rollback()
                print(f"Failed to process {filename}: {e}")
            time.sleep(REQUEST_DELAY_SECONDS)

    cursor.close()
    conn.close()
    print(f"\nDone! {processed} new sessions processed.")


if __name__ == "__main__":
    main()
