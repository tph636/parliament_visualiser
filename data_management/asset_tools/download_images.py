import os
import time
from pathlib import Path

import requests
from PIL import Image
from io import BytesIO

from db_ops.db_util import connectToDb

# Base URL for images
base_url = "https://avoindata.eduskunta.fi/attachment/member/pictures/"

# Be polite to the image service: pause between requests.
REQUEST_DELAY_SECONDS = 0.2

HIGH_RES_DIR = "./assets/images/high-res"
LOW_RES_DIR = "./assets/images/low-res"
# Empty marker files for pictures the service does not have. Without them
# the daily roster rebuild would resurrect the image name and the same
# missing picture would be re-fetched (a doomed request) every day. Markers
# older than MARKER_RETRY_DAYS are retried once, in case the service added
# the picture later.
MARKER_RETRY_DAYS = 90
MISSING_DIR = "./assets/images/missing"


def download_and_resize_images(image_name):
    try:
        # Download image
        response = requests.get(base_url + image_name)
        response.raise_for_status()
        img = Image.open(BytesIO(response.content))

        high_res_path = os.path.join(HIGH_RES_DIR, image_name)
        low_res_path = os.path.join(LOW_RES_DIR, image_name)

        # Save through temp files and rename atomically: an interrupted run
        # must never leave a truncated picture that looks complete.
        high_tmp = high_res_path + ".tmp"
        img.save(high_tmp)
        os.replace(high_tmp, high_res_path)

        # Resize and save low-res image
        img = img.resize((70, int((70 / img.width) * img.height)), Image.LANCZOS)
        low_tmp = low_res_path + ".tmp"
        img.save(low_tmp)
        os.replace(low_tmp, low_res_path)

        print(f"Downloaded and resized {image_name}")
        return True

    except Exception as e:
        print(f"Failed to download {image_name}: {e}")
        # Do not leave a high-res file without its low-res pair.
        high_res_path = os.path.join(HIGH_RES_DIR, image_name)
        if os.path.exists(high_res_path) and not os.path.exists(
            os.path.join(LOW_RES_DIR, image_name)
        ):
            os.remove(high_res_path)
        return False


def image_is_known_missing(image_name):
    """Marker age in days, or None when the picture is not marked missing."""
    marker = os.path.join(MISSING_DIR, image_name)
    if not os.path.exists(marker):
        return None
    return (time.time() - os.path.getmtime(marker)) / 86400


def mark_image_missing(image_name):
    Path(os.path.join(MISSING_DIR, image_name)).touch()


def unmark_image_missing(image_name):
    marker = os.path.join(MISSING_DIR, image_name)
    if os.path.exists(marker):
        os.remove(marker)


def clear_image_in_roster(conn, cursor, person_id, image_name):
    """The official picture does not exist: show the placeholder instead."""
    cursor.execute(
        'UPDATE government_members SET image = NULL WHERE person_id = %s AND image = %s',
        (person_id, image_name)
    )
    conn.commit()


def main(args=None):

    # Connect to the database
    conn, cursor = connectToDb()

    # Create directories
    for directory in (HIGH_RES_DIR, LOW_RES_DIR, MISSING_DIR):
        os.makedirs(directory, exist_ok=True)

    # Fetch distinct image names across all government rosters
    cursor.execute('''
        SELECT DISTINCT person_id, image FROM government_members WHERE image IS NOT NULL
    ''')
    rows = cursor.fetchall()

    for person_id, image_name in rows:
        if image_name is None:
            continue

        if os.path.exists(os.path.join(LOW_RES_DIR, image_name)):
            continue

        marker_age = image_is_known_missing(image_name)
        if marker_age is not None and marker_age < MARKER_RETRY_DAYS:
            # Known-missing picture: no request. The daily roster rebuild
            # resets the image name, so keep showing the placeholder.
            clear_image_in_roster(conn, cursor, person_id, image_name)
            continue

        if download_and_resize_images(image_name):
            # The service may have added the picture later: clear any stale marker
            unmark_image_missing(image_name)
        else:
            mark_image_missing(image_name)
            clear_image_in_roster(conn, cursor, person_id, image_name)

        time.sleep(REQUEST_DELAY_SECONDS)

    cursor.close()
    conn.close()

    print(f"Images up to date ({len(rows)} members checked)")
