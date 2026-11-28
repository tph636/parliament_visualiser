import json
import requests
from db_ops.db_util import connectToDb
from db_ops.party_colors import party_color

def fetch_data():
    url = "https://avoindata.eduskunta.fi/api/v1/seating/"
    response = requests.get(url)
    response.raise_for_status()
    return response.json()

def main(args=None):
    print("Updating seating of parliament postgres")

    conn, cursor = connectToDb()

    # Drop the table if it already exists
    cursor.execute('DROP TABLE IF EXISTS seating_of_parliament')

    # Create the seating plan table with the new party_color and image columns
    cursor.execute('''
        CREATE TABLE seating_of_parliament (
            heteka_id INTEGER PRIMARY KEY,
            seat_number INTEGER,
            lastname TEXT,
            firstname TEXT,
            party TEXT,
            minister BOOLEAN,
            image TEXT,
            party_color TEXT
        )
    ''')

    # Fetch the data
    data = fetch_data()

    # Insert data into the table
    for member in data:
        party_color_value = party_color(member['party'])  # Default to 'grey' if party not found
        picture_name = member['pictureUrl'].split('/')[-1] if member['pictureUrl'] else None

        cursor.execute('''
            INSERT INTO seating_of_parliament (
                heteka_id, seat_number, lastname, firstname,
                party, minister, image, party_color
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        ''', (
            member['hetekaId'],
            member['seatNumber'],
            member['lastname'],
            member['firstname'],
            member['party'],
            member['minister'],
            picture_name,
            party_color_value
        ))

    conn.commit()
    cursor.close()
    conn.close()

if __name__ == "__main__":
    main()
