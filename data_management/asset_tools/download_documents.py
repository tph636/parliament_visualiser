import os
import re
import time

import requests

from db_ops.governments import government_years

BASE_URL = (
    "https://s3-eu-west-1.amazonaws.com/"
    "eduskunta-avoindata-documents-prod/vaski%2FPTK-{number}%2B{year}-vp.pdf"
)

# Be polite to the document service: download sequentially with a pause
# between requests.
REQUEST_DELAY_SECONDS = 1.0


def get_downloaded_numbers(folder, year):
    """PTK numbers already downloaded for a year."""
    pattern = re.compile(r"PTK-(\d+)\+" + str(year) + r"-vp\.pdf")
    numbers = set()
    for filename in os.listdir(folder):
        match = pattern.match(filename)
        if match:
            numbers.add(int(match.group(1)))
    return numbers


def download_year(year, documents_root):
    """Download any missing PTK documents for one year.

    PTK numbers restart from 1 each year and are published sequentially,
    so downloading stops at the first missing number.
    """
    folder = os.path.join(documents_root, str(year))
    os.makedirs(folder, exist_ok=True)

    downloaded = get_downloaded_numbers(folder, year)
    next_number = 1
    while next_number in downloaded:
        next_number += 1

    while True:
        url = BASE_URL.format(number=next_number, year=year)
        response = requests.get(url)

        if response.status_code != 200:
            print(
                f"FINISHED {year}. No document at PTK-{next_number}+{year}-vp.pdf "
                f"(status code {response.status_code})."
            )
            break

        file_path = os.path.join(folder, f"PTK-{next_number}+{year}-vp.pdf")
        with open(file_path, "wb") as file:
            file.write(response.content)
        print(f"Downloaded: {file_path}")
        next_number += 1
        time.sleep(REQUEST_DELAY_SECONDS)


def main(args=None):
    documents_root = "./assets/documents"

    for year in government_years():
        download_year(year, documents_root)


if __name__ == "__main__":
    main()
