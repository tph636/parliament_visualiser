"""Government configuration.

Official government terms as appointed by the President of Finland
(source: Valtioneuvosto / Eduskunta). The end date of a government is the
appointment date of the next one; the sitting government has no end date.

Adding an older government here automatically extends document downloads
and government rosters to cover it.
"""

import datetime

GOVERNMENTS = [
    {"slug": "rinne", "name": "Rinteen hallitus", "start_date": "2019-06-06", "end_date": "2019-12-10"},
    {"slug": "marin", "name": "Marinin hallitus", "start_date": "2019-12-10", "end_date": "2023-06-20"},
    {"slug": "orpo", "name": "Orpon hallitus", "start_date": "2023-06-20", "end_date": None},
]


def parse_date(value):
    """Parse YYYY-MM-DD into a date; None stays None."""
    if value is None:
        return None
    return datetime.date.fromisoformat(value)


def government_years():
    """Every year whose PTK document series may contain sessions under a configured government.

    PTK numbering restarts each year, so all years from the earliest start
    to the latest end must be downloaded.
    """
    years = set()
    for government in GOVERNMENTS:
        years.add(parse_date(government["start_date"]).year)
        end = government["end_date"]
        if end is None:
            years.add(datetime.date.today().year)
        else:
            years.add(parse_date(end).year)
    return list(range(min(years), max(years) + 1))


def resolve_government(session_date):
    """Return the government a session date falls under.

    Intervals are half-open: [start_date, end_date). Returns the government
    dict, or None when the date is not covered by any configured government.
    """
    for government in GOVERNMENTS:
        start = parse_date(government["start_date"])
        end = parse_date(government["end_date"])
        if session_date >= start and (end is None or session_date < end):
            return government
    return None


def current_government():
    """The government in office today."""
    today = datetime.date.today()
    return resolve_government(today)
