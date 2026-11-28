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
    """Download one PTK document. Returns (number, content) or (number, None)."""
    url = BASE_URL.format(number=number, year=year)
    response = requests.get(url)
    if response.status_code == 200:
        return number, response.content
    return number, None


def save_document(folder, year, number, content):
    file_path = os.path.join(folder, f"PTK-{number}+{year}-vp.pdf")
    # Write through a temp file and rename atomically: an interrupted run
    # must never leave a truncated PDF that looks complete on disk and
    # fails to parse forever.
    tmp_path = file_path + ".tmp"
    with open(tmp_path, "wb") as file:
        file.write(content)
    os.replace(tmp_path, file_path)
    print(f"Downloaded: {file_path}")


def download_year(year, documents_root):
    """Download any missing PTK documents for one year.

    PTK numbers restart from 1 each year and are published sequentially,
    so probing stops at the first missing number. The next expected number
    is probed alone first: finished years cost a single request instead of
    a full batch, keeping the daily cron cheap.
    """
    folder = os.path.join(documents_root, str(year))
    os.makedirs(folder, exist_ok=True)

    downloaded = get_downloaded_numbers(folder, year)
    next_number = 1
    while next_number in downloaded:
        next_number += 1

    # One probe: if the next expected PTK is not in the store, nothing after
    # it exists either and the year is up to date.
    number, content = fetch_document(year, next_number)
    if content is None:
        print(f"FINISHED {year}. No document at PTK-{next_number}+{year}-vp.pdf.")
        return
    save_document(folder, year, number, content)
    next_number += 1

    with ThreadPoolExecutor(max_workers=DOWNLOAD_WORKERS) as pool:
        while True:
            batch = [n for n in range(next_number, next_number + BATCH_SIZE) if n not in downloaded]
            if not batch:
                break

            found_end = False
            for number, content in pool.map(lambda n: fetch_document(year, n), batch):
                if content is None:
                    found_end = True
                    continue
                save_document(folder, year, number, content)

            if found_end:
                print(f"FINISHED {year}. No document at PTK-{next_number}+{year}-vp.pdf.")
                break

            next_number += len(batch)


def main(args=None):
    documents_root = "./assets/documents"

    for year in government_years():
        download_year(year, documents_root)


if __name__ == "__main__":
    main()
