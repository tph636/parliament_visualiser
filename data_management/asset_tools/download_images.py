import os
import time

import requests
from PIL import Image
from io import BytesIO

from db_ops.db_util import connectToDb

# Base URL for images
base_url = "https://avoindata.eduskunta.fi/attachment/member/pictures/"

# Be polite to the image service: pause between requests.
REQUEST_DELAY_SECONDS = 0.5


def download_and_resize_images(image_name):
    try:
        # Download image
        response = requests.get(base_url + image_name)
        response.raise_for_status()
        img = Image.open(BytesIO(response.content))

        # Save high-res image
        high_res_path = f"./assets/images/high-res/{image_name}"
        img.save(high_res_path)

        # Resize and save low-res image
        low_res_path = f"./assets/images/low-res/{image_name}"
        img = img.resize((70, int((70 / img.width) * img.height)), Image.LANCZOS)
        img.save(low_res_path)

        print(f"Downloaded and resized {image_name}")
        return True

    except Exception as e:
        print(f"Failed to download {image_name}: {e}")
        return False


def main(args=None):

    # Connect to the database
    conn, cursor = connectToDb()

    # Create directories
    os.makedirs('./assets/images/high-res', exist_ok=True)
    os.makedirs('./assets/images/low-res', exist_ok=True)

    # Fetch distinct image names across all government rosters
    cursor.execute('''
        SELECT DISTINCT person_id, image FROM government_members WHERE image IS NOT NULL
    ''')
    rows = cursor.fetchall()

    missing_images = []

    for person_id, image_name in rows:
        if image_name is None:
            continue

        low_res_path = f"./assets/images/low-res/{image_name}"
        if os.path.exists(low_res_path):
            continue

        if not download_and_resize_images(image_name):
            # Official picture does not exist for this member
            missing_images.append((person_id, image_name))

        time.sleep(REQUEST_DELAY_SECONDS)

    for person_id, image_name in missing_images:
        cursor.execute(
            'UPDATE government_members SET image = NULL WHERE person_id = %s AND image = %s',
            (person_id, image_name)
        )
        conn.commit()

    print(f"Images up to date ({len(rows)} members checked, {len(missing_images)} without a picture)")

    # Clean up
    cursor.close()
    conn.close()


if __name__ == "__main__":
    main()
