import datetime
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor

import requests

from db_ops.governments import government_years

BASE_URL = (
    "https://s3-eu-west-1.amazonaws.com/"
    "eduskunta-avoindata-documents-prod/vaski%2FPTK-{number}%2B{year}-vp.pdf"
)

# The document store is an S3 bucket, so a small bounded pool is safe.
# The Eduskunta JSON API is always fetched sequentially with pauses.
DOWNLOAD_WORKERS = 8
# PTK numbers are published in order; probe this many at a time per year.
BATCH_SIZE = 16

# A past year is only marked complete this many days into the following
# year, so late-published December sessions are still caught. Until the
# grace period passes, the year keeps its daily probe.
PAST_YEAR_GRACE_DAYS = 14

# Marker file written in a year's folder once the year is confirmed
# complete. Marked years are never probed again; on a fresh init no
# markers exist, so all years are backfilled first.
COMPLETE_MARKER = ".complete"


def get_downloaded_numbers(folder, year):
    """PTK numbers already downloaded for a year."""
    pattern = re.compile(r"PTK-(\d+)\+" + str(year) + r"-vp\.pdf")
    numbers = set()
    for filename in os.listdir(folder):
        match = pattern.match(filename)
        if match:
            numbers.add(int(match.group(1)))
    return numbers


def fetch_document(year, number):
    """Download one PTK document.

    Returns (number, content, not_found). content is the PDF bytes on
    success. not_found is True only on a genuine 404; transient errors
    return content=None with not_found=False, so they are retried on the
    next run instead of being mistaken for the end of the year.
    """
    url = BASE_URL.format(number=number, year=year)
    try:
        response = requests.get(url)
    except requests.RequestException:
        return number, None, False
    if response.status_code == 200:
        return number, response.content, False
    return number, None, response.status_code == 404


def save_document(folder, year, number, content):
    """Save one PTK document."""
    file_path = os.path.join(folder, f"PTK-{number}+{year}-vp.pdf")
    # Write through a temp file and rename atomically: an interrupted run
    # must never leave a truncated PDF that looks complete on disk and
    # fails to parse forever.
    tmp_path = file_path + ".tmp"
    with open(tmp_path, "wb") as file:
        file.write(content)
    os.replace(tmp_path, file_path)
    print(f"Downloaded: {file_path}")


def year_is_safely_past(year):
    """True once the year ended more than PAST_YEAR_GRACE_DAYS ago."""
    grace_end = datetime.date(year + 1, 1, 1) + datetime.timedelta(days=PAST_YEAR_GRACE_DAYS)
    return datetime.date.today() >= grace_end


def mark_year_complete(folder):
    """Write the marker that exempts a year from all future probes."""
    with open(os.path.join(folder, COMPLETE_MARKER), "w"):
        pass


def download_year(year, documents_root):
    """Download any missing PTK documents for one year.

    PTK numbers restart from 1 each year and are published sequentially,
    so probing stops at the first missing number. The next expected number
    is probed alone first: finished years cost a single request instead of
    a full batch, keeping the daily cron cheap.

    Once a past year is confirmed finished (genuine 404, no transient
    errors, grace period passed), a .complete marker is written and the
    year is never probed again. Only the current year keeps its daily
    probe; past years are fetched once (initial backfill) and then left
    alone.
    """
    folder = os.path.join(documents_root, str(year))
    os.makedirs(folder, exist_ok=True)

    downloaded = get_downloaded_numbers(folder, year)
    next_number = 1
    while next_number in downloaded:
        next_number += 1

    def finish(saw_transient):
        if not saw_transient and year_is_safely_past(year):
            mark_year_complete(folder)
            print(f"MARKED {year} complete; it will not be probed again.")

    # One probe: if the next expected PTK is not in the store, nothing
    # after it exists either and the year is up to date.
    number, content, not_found = fetch_document(year, next_number)
    if content is None:
        if not_found:
            print(f"FINISHED {year}. No document at PTK-{next_number}+{year}-vp.pdf.")
            finish(saw_transient=False)
        else:
            print(f"WARNING {year}: transient error probing PTK-{next_number}+{year}-vp.pdf; retrying next run.")
        return
    save_document(folder, year, number, content)
    next_number += 1

    with ThreadPoolExecutor(max_workers=DOWNLOAD_WORKERS) as pool:
        while True:
            batch = [n for n in range(next_number, next_number + BATCH_SIZE) if n not in downloaded]
            if not batch:
                break

            found_end = False
            saw_transient = False
            first_missing = None
            for number, content, not_found in pool.map(lambda n: fetch_document(year, n), batch):
                if content is not None:
                    save_document(folder, year, number, content)
                elif not_found:
                    if first_missing is None:
                        first_missing = number
                    found_end = True
                else:
                    saw_transient = True

            if found_end or saw_transient:
                if found_end:
                    print(f"FINISHED {year}. No document at PTK-{first_missing}+{year}-vp.pdf.")
                    finish(saw_transient)
                else:
                    print(f"WARNING {year}: transient errors in batch; retrying next run.")
                break

            next_number += len(batch)


def main(args=None):
    documents_root = "./assets/documents"
    current_year = datetime.date.today().year

    for year in sorted(government_years()):
        if year > current_year:
            # Future years cannot have documents yet.
            continue
        folder = os.path.join(documents_root, str(year))
        if os.path.exists(os.path.join(folder, COMPLETE_MARKER)):
            print(f"SKIP {year}: marked complete.")
            continue
        download_year(year, documents_root)


if __name__ == "__main__":
    main()
