"""Fetch member data from the Eduskunta open data API (api.eduskunta.fi).

One search request (category kansanedustaja, maxResults 10000) returns every
MP ever with full details — the same JSON the detail endpoint serves, verified
field-for-field. The run is made once a month (cron, first week of the month);
it refreshes all members, which is also how newly elected MPs are found,
within a month. On a fresh database the same single request backfills
everything. --person-ids filters the one response to specific members
(manual use).

Detail JSON is normalized into the exact shapes the rest of the pipeline and
the frontend expect — DD.MM.YYYY date strings, legacy jsonb key names, Finnish
group codes lowercased — so the schema, backend and frontend are unaffected
by the API change. Dates in jsonb stay DD.MM.YYYY because
db_ops/update_government_members.py parses them with parse_fi_date.
"""

import datetime

import requests

from db_ops.db_util import connectToDb

SEARCH_URL = "https://api.eduskunta.fi/api/v1/search"


def iso_to_fi(value):
    """'2019-06-06' -> '06.06.2019'; None/empty -> None (legacy date format)."""
    if not value:
        return None
    return datetime.date.fromisoformat(value).strftime("%d.%m.%Y")


def fi_name(obj):
    """Pick the Finnish string from a {fi, sv, en} object (or a plain string)."""
    if isinstance(obj, dict):
        return obj.get("fi")
    return obj


ROMAN_NUMERALS = {"II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"}


def government_name(hallitus):
    """'LIPPONEN II' -> 'Lipponen II' (legacy capitalization, roman numerals kept)."""
    if not hallitus:
        return None
    return " ".join(w if w in ROMAN_NUMERALS else w.capitalize() for w in hallitus.split())


def normalize_member(d):
    """Map one API member detail onto the legacy member_of_parliament shape."""
    group = d.get("viimeisinEduskuntaryhma") or {}
    group_name = group.get("nimi") or {}
    minister_now = any(
        (d.get("nykyinenMinisteriys") or {}).get(lang) for lang in ("fi", "sv", "en")
    )

    education = [
        {
            "name": fi_name(k.get("nimi")),
            "year": str(k["vuosi"]) if k.get("vuosi") is not None else None,
            "institution": fi_name(k.get("oppilaitos")) or "",
        }
        for k in (d.get("koulutukset") or [])
        if fi_name(k.get("nimi"))
    ]
    work_history = [
        {"name": t.get("tyopaikka"), "period": t.get("aikajakso")}
        for t in ((d.get("tyoura") or {}).get("fi") or [])
        if t.get("tyopaikka")
    ]
    minister_roles = [
        {
            "name": r.get("nimi"),
            "ministry": r.get("ministeriys"),
            "government": government_name(r.get("hallitus")),
            "start_date": iso_to_fi(r.get("alkupvm")),
            "end_date": iso_to_fi(r.get("loppupvm")),
        }
        for r in sorted(
            (d.get("valtioneuvostonJasenyydet") or {}).get("fi") or [],
            key=lambda r: r.get("alkupvm") or "",
        )
    ]

    # Committees and other bodies; current vs previous split by end date,
    # matching the legacy Nykyiset/AiemmatToimielinjasenyydet split. The API
    # lists committees in both valiokuntajasenyydet and toimielinjasenyydet,
    # so duplicates are removed by (name, role, start, end).
    bodies = []
    seen = set()

    def add_body(name, role, start, end):
        key = (name, role, start, end)
        if name and key not in seen:
            seen.add(key)
            bodies.append({"name": name, "role": role, "start": start, "end": end})

    for v in d.get("valiokuntajasenyydet") or []:
        add_body(fi_name(v.get("valiokuntaNimi")), fi_name(v.get("rooli")), v.get("alkupvm"), v.get("loppupvm"))
    for t in ((d.get("toimielinjasenyydet") or {}).get("fi") or []):
        add_body(t.get("nimi"), t.get("rooli"), t.get("alkupvm"), t.get("loppupvm"))
    current_committees = [
        {"name": b["name"], "role": b["role"], "start_date": iso_to_fi(b["start"])}
        for b in bodies
        if b["name"] and not b["end"]
    ]
    previous_committees = [
        {
            "name": b["name"],
            "role": b["role"],
            "start_date": iso_to_fi(b["start"]),
            "end_date": iso_to_fi(b["end"]),
        }
        for b in bodies
        if b["name"] and b["end"]
    ]

    # Affiliations and gifts: everything except gift declarations counts as
    # affiliations (including income declarations, as in the legacy data).
    # Sorted by jarjestys to keep the legacy declaration order.
    affiliations = []
    gifts = []
    declarations = sorted(
        (d.get("sidonnaisuudet") or {}).get("fi") or [],
        key=lambda s: s.get("jarjestys") or 0,
    )
    for s in declarations:
        text = s.get("sidonta")
        if not text or text == "Ei ilmoitettavia sidonnaisuuksia":
            continue
        if s.get("ilmoitusTyyppi") == "lahjailmoitus":
            gifts.append(text)
        else:
            affiliations.append(text)

    mp_terms = []
    for g in d.get("eduskuntaryhmat") or []:
        if not g.get("alkupvm"):
            continue
        mp_terms.append(
            {
                "group_code": (g.get("tunnus") or "").split("~")[0].lower(),
                "group_name": fi_name(g.get("nimi")),
                "start_date": g["alkupvm"],
                "end_date": g.get("loppupvm"),
            }
        )

    return {
        "person_id": int(d["henkilonro"]),
        "lastname": (d.get("sukunimi") or "").strip(),
        "firstname": (d.get("kutsumanimi") or d.get("etunimet") or "").strip(),
        "party": group_name.get("en") or "",
        "minister": "t" if minister_now else "f",
        "birth_year": d.get("syntymavuosi"),
        "birth_place": d.get("syntymapaikka"),
        "current_municipality": d.get("kotikunta"),
        "profession": fi_name(d.get("ammatti")),
        "parliament_group": fi_name(group.get("nimi")),
        "education": education,
        "work_history": work_history,
        "minister_roles": minister_roles,
        "current_committees": current_committees,
        "previous_committees": previous_committees,
        "affiliations": affiliations,
        "gifts": gifts,
        "mp_terms": mp_terms,
    }


def create_tables(cursor):
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS member_of_parliament (
            person_id INTEGER PRIMARY KEY NOT NULL,
            lastname TEXT NOT NULL,
            firstname TEXT NOT NULL,
            party TEXT NOT NULL,
            minister TEXT NOT NULL,
            birth_year INTEGER,
            birth_place TEXT,
            current_municipality TEXT,
            profession TEXT,
            parliament_group TEXT,
            education JSONB,
            work_history JSONB,
            minister_roles JSONB,
            current_committees JSONB,
            previous_committees JSONB,
            affiliations JSONB,
            gifts JSONB
        )
    """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS mp_terms (
            person_id INTEGER NOT NULL,
            group_code TEXT,
            group_name TEXT,
            start_date DATE NOT NULL,
            end_date DATE,
            PRIMARY KEY (person_id, start_date, group_code)
        )
    """
    )


def fetch_all_members():
    """Every member with full details, via the search API (paginated).

    Large responses arrive as a 302 redirect to a presigned URL, which
    requests follows transparently. Each result wraps the member JSON —
    identical to the detail endpoint's response — under 'kansanedustaja'.
    """
    members = []
    start = 0
    while True:
        body = {
            "category": "kansanedustaja",
            "query": "",
            "maxResults": 10000,
            "startFromIndex": start,
            "combinedSearch": False,
            "sort": [],
        }
        response = requests.post(SEARCH_URL, json=body, timeout=120)
        response.raise_for_status()
        payload = response.json()
        batch = payload.get("results", [])
        members.extend(r.get("kansanedustaja") or {} for r in batch)
        total = payload.get("searchMetadata", {}).get("totalResultCount", 0)
        start += len(batch)
        if not batch or start >= total:
            return members


def upsert_member(cursor, m):
    import json

    cursor.execute(
        """
        INSERT INTO member_of_parliament (
            person_id, lastname, firstname, party, minister,
            birth_year, birth_place, current_municipality, profession,
            parliament_group, education, work_history, minister_roles,
            current_committees, previous_committees, affiliations, gifts
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (person_id) DO UPDATE SET
            lastname = EXCLUDED.lastname,
            firstname = EXCLUDED.firstname,
            party = EXCLUDED.party,
            minister = EXCLUDED.minister,
            birth_year = EXCLUDED.birth_year,
            birth_place = EXCLUDED.birth_place,
            current_municipality = EXCLUDED.current_municipality,
            profession = EXCLUDED.profession,
            parliament_group = EXCLUDED.parliament_group,
            education = EXCLUDED.education,
            work_history = EXCLUDED.work_history,
            minister_roles = EXCLUDED.minister_roles,
            current_committees = EXCLUDED.current_committees,
            previous_committees = EXCLUDED.previous_committees,
            affiliations = EXCLUDED.affiliations,
            gifts = EXCLUDED.gifts
        """,
        (
            m["person_id"],
            m["lastname"],
            m["firstname"],
            m["party"],
            m["minister"],
            m["birth_year"],
            m["birth_place"],
            m["current_municipality"],
            m["profession"],
            m["parliament_group"],
            json.dumps(m["education"]),
            json.dumps(m["work_history"]),
            json.dumps(m["minister_roles"]),
            json.dumps(m["current_committees"]),
            json.dumps(m["previous_committees"]),
            json.dumps(m["affiliations"]),
            json.dumps(m["gifts"]),
        ),
    )

    cursor.execute("DELETE FROM mp_terms WHERE person_id = %s", (m["person_id"],))
    for term in m["mp_terms"]:
        cursor.execute(
            """
            INSERT INTO mp_terms (person_id, group_code, group_name, start_date, end_date)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (person_id, start_date, group_code) DO NOTHING
            """,
            (
                m["person_id"],
                term["group_code"],
                term["group_name"],
                datetime.date.fromisoformat(term["start_date"]),
                datetime.date.fromisoformat(term["end_date"]) if term["end_date"] else None,
            ),
        )


def main(args=None):
    person_ids = getattr(args, "person_ids", None) or []
    conn, cursor = connectToDb()
    create_tables(cursor)
    conn.commit()

    members = fetch_all_members()
    if person_ids:
        wanted = {int(i) for i in person_ids}
        members = [m for m in members if int(m.get("henkilonro") or 0) in wanted]
        print(f"Refreshing {len(members)} requested members")
    else:
        print(f"Fetched {len(members)} members in one request")

    done = 0
    for i, d in enumerate(members):
        try:
            upsert_member(cursor, normalize_member(d))
            done += 1
        except Exception as e:
            print(f"Failed to process member {d.get('henkilonro')}: {e}")
        if i % 100 == 99:
            conn.commit()

    conn.commit()
    cursor.close()
    conn.close()
    print(f"Done! {done} members processed.")


if __name__ == "__main__":
    main()
