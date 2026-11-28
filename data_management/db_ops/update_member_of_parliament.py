import datetime
import json
import time
import xml.etree.ElementTree as ET

import requests

from db_ops.db_util import connectToDb

MEMBERS_URL = "https://avoindata.eduskunta.fi/api/v1/tables/MemberOfParliament/rows"
PER_PAGE = 100
# Be polite to the open data service: pause between paged requests.
REQUEST_DELAY_SECONDS = 1.0


def parse_fi_date(value):
    """Parse a DD.MM.YYYY date from the member XML; returns None when empty."""
    if not value:
        return None
    day, month, year = value.split(".")
    return datetime.date(int(year), int(month), int(day))


def extract_person_data(xml_str):
    """Extract biographic details and parliament group memberships from the member XML."""

    if not xml_str:
        return None

    data = {
        "birth_year": None,
        "birth_place": None,
        "current_municipality": None,
        "profession": None,
        "parliament_group": None,
        "education": [],
        "work_history": [],
        "minister_roles": [],
        "current_committees": [],
        "previous_committees": [],
        "affiliations": [],
        "gifts": [],
        "mp_terms": [],
    }

    try:
        root = ET.fromstring(xml_str)

        # Henkilötiedot
        data["birth_year"] = root.findtext(".//SyntymaPvm")
        data["birth_place"] = root.findtext(".//SyntymaPaikka")
        data["current_municipality"] = root.findtext(".//NykyinenKotikunta")
        data["profession"] = root.findtext(".//Ammatti")
        data["parliament_group"] = root.findtext(".//NykyinenEduskuntaryhma/Nimi")

        # Koulutus
        for education in root.findall(".//Koulutus"):
            data["education"].append(
                {
                    "name": education.findtext("Nimi"),
                    "institution": education.findtext("Oppilaitos"),
                    "year": education.findtext("Vuosi"),
                }
            )

        # Työura
        for work in root.findall(".//Tyo"):
            data["work_history"].append(
                {
                    "name": work.findtext("Nimi"),
                    "period": work.findtext("AikaJakso"),
                }
            )

        # Ministeritehtävät
        for minister_role in root.findall(".//ValtioneuvostonJasenyydet/Jasenyys"):
            data["minister_roles"].append(
                {
                    "ministry": minister_role.findtext("Ministeriys"),
                    "name": minister_role.findtext("Nimi"),
                    "government": minister_role.findtext("Hallitus"),
                    "start_date": minister_role.findtext("AlkuPvm"),
                    "end_date": minister_role.findtext("LoppuPvm"),
                }
            )

        # Nykyiset toimielimet
        for committee in root.findall(".//NykyisetToimielinjasenyydet/Toimielin"):
            data["current_committees"].append(
                {
                    "name": committee.findtext("Nimi"),
                    "role": committee.findtext(".//Jasenyys/Rooli"),
                    "start_date": committee.findtext(".//Jasenyys/AlkuPvm"),
                }
            )

        # Aiemmat toimielimet
        for committee in root.findall(".//AiemmatToimielinjasenyydet/Toimielin"):
            data["previous_committees"].append(
                {
                    "name": committee.findtext("Nimi"),
                    "role": committee.findtext(".//Jasenyys/Rooli"),
                    "start_date": committee.findtext(".//Jasenyys/AlkuPvm"),
                    "end_date": committee.findtext(".//Jasenyys/LoppuPvm"),
                }
            )

        # Sidonnaisuudet
        for affiliation in root.findall(".//Sidonnaisuudet/Sidonnaisuus"):
            group = affiliation.findtext("RyhmaOtsikko")
            sidonta = affiliation.findtext("Sidonta")

            # Skip gifts
            if group == "Lahjailmoitus":
                continue

            if sidonta and sidonta != "Ei ilmoitettavia sidonnaisuuksia":
                data["affiliations"].append(sidonta)

        # Lahjailmoitukset
        for gift in root.findall(".//Sidonnaisuudet/Sidonnaisuus[RyhmaOtsikko=\"Lahjailmoitus\"]"):
            sidonta = gift.findtext("Sidonta")
            if sidonta:
                data["gifts"].append(sidonta)

        # Kansanedustajan eduskuntaryhmäjäsenyydet (termin hallituksen aikana)
        for membership in root.findall(".//Eduskuntaryhmat/NykyinenEduskuntaryhma"):
            start = parse_fi_date(membership.findtext("AlkuPvm"))
            if start:
                data["mp_terms"].append(
                    {
                        "group_name": membership.findtext("Nimi"),
                        "group_code": membership.findtext("Tunnus"),
                        "start_date": start,
                        "end_date": None,
                    }
                )

        for group in root.findall(".//Eduskuntaryhmat/EdellisetEduskuntaryhmat/Eduskuntaryhma"):
            for membership in group.findall("Jasenyys"):
                start = parse_fi_date(membership.findtext("AlkuPvm"))
                if not start:
                    continue
                data["mp_terms"].append(
                    {
                        "group_name": group.findtext("Nimi"),
                        "group_code": group.findtext("Tunnus"),
                        "start_date": start,
                        "end_date": parse_fi_date(membership.findtext("LoppuPvm")),
                    }
                )

    except Exception as e:
        print(f"Error parsing XML: {e}")

    return data


def fetch_members_page(page):
    response = requests.get(MEMBERS_URL, params={"perPage": PER_PAGE, "page": page})
    response.raise_for_status()
    return response.json()


def upsert_member(cursor, row, column_names):
    person_id = int(row[column_names.index("personId")])
    lastname = (row[column_names.index("lastname")] or "").strip()
    firstname = (row[column_names.index("firstname")] or "").strip()
    party = (row[column_names.index("party")] or "").strip()
    minister = row[column_names.index("minister")] or "f"

    xml_data_fi = row[column_names.index("XmlDataFi")]
    xml_data = row[column_names.index("XmlData")]

    person_data = extract_person_data(xml_data_fi or xml_data) or {}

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
            person_id,
            lastname,
            firstname,
            party,
            minister,
            person_data.get("birth_year"),
            person_data.get("birth_place"),
            person_data.get("current_municipality"),
            person_data.get("profession"),
            person_data.get("parliament_group"),
            json.dumps(person_data.get("education", [])),
            json.dumps(person_data.get("work_history", [])),
            json.dumps(person_data.get("minister_roles", [])),
            json.dumps(person_data.get("current_committees", [])),
            json.dumps(person_data.get("previous_committees", [])),
            json.dumps(person_data.get("affiliations", [])),
            json.dumps(person_data.get("gifts", [])),
        ),
    )

    cursor.execute("DELETE FROM mp_terms WHERE person_id = %s", (person_id,))
    for term in person_data.get("mp_terms", []):
        cursor.execute(
            """
            INSERT INTO mp_terms (person_id, group_code, group_name, start_date, end_date)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (person_id, start_date, group_code) DO NOTHING
        """,
            (
                person_id,
                term["group_code"] or "",
                term["group_name"],
                term["start_date"],
                term["end_date"],
            ),
        )

    return person_id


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


def main(args=None):
    person_ids = getattr(args, "person_ids", None) or []
    conn, cursor = connectToDb()
    create_tables(cursor)

    if person_ids:
        # Refresh a handful of members (e.g. new MPs seen in the seating plan)
        for person_id in person_ids:
            data = requests.get(
                MEMBERS_URL,
                params={
                    "perPage": 10,
                    "page": 0,
                    "columnName": "personId",
                    "columnValue": person_id,
                },
            )
            data.raise_for_status()
            payload = data.json()
            for row in payload["rowData"]:
                upsert_member(cursor, row, payload["columnNames"])
            time.sleep(REQUEST_DELAY_SECONDS)
        print(f"Refreshed {len(person_ids)} members")
    else:
        # Full scan of every member the open data API knows (a few dozen paged
        # requests, one second apart).
        page = 0
        count = 0
        while True:
            payload = fetch_members_page(page)
            column_names = payload["columnNames"]
            for row in payload["rowData"]:
                upsert_member(cursor, row, column_names)
                count += 1
            print(f"Processed {count} members (page {page})")
            if not payload["hasMore"]:
                break
            page += 1
            time.sleep(REQUEST_DELAY_SECONDS)
        print(f"Processed {count} members in total")

    conn.commit()
    cursor.close()
    conn.close()


if __name__ == "__main__":
    main()
