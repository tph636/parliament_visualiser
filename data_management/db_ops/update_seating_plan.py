"""Manual seating plans: one text file per government in seating_plans/.

The real chamber seating is a human decision the open data API cannot give
us, so each government's plan is hand-maintained as a seat grid that looks
like the plan on screen. `python main.py update_seating_plan` materializes
the files into the seating_plan_seats table; the backend and frontend render
that table as-is.

File format (seating_plans/<government slug>.txt):

- One seat line per chamber row, 9 lines total; lines starting with '#' are
  comments, blank lines are ignored.
- Line 1 is the speaker's seat, written as the speaker's party abbreviation
  (e.g. `ps` for Jussi Halla-aho, `kesk` for Matti Vanhanen).
- Lines 2-9 are the chamber rows, written left to right exactly as the plan
  appears on screen (the speaker's view: the political left wing is on the
  right edge of the line). Aisles between seat blocks are `|`.
- Each seat is a party abbreviation (vas, sd, vihr, kesk, r, kd, kok, ps,
  liik, tv, ...) or `-` for an empty seat.
- seat_in_row counts seats left to right from 1.

The block structure mirrors PLAN in
frontend/app/components/Seatingplan/Seatingplan.tsx - keep the two in sync.
"""

import os
import re

from db_ops.db_util import connectToDb
from db_ops.party_colors import party_color, PARTY_COLORS

# Seats per block per row, in screen order (left edge first).
# Mirrors PLAN in frontend/app/components/Seatingplan/Seatingplan.tsx.
CHAMBER_ROWS = [
    [1],
    [5, 3, 3, 5],
    [7, 4, 4, 7],
    [8, 5, 5, 8],
    [10, 6, 6, 10],
    [8, 7, 7, 8],
    [6, 8, 8, 7],
    [4, 9, 9, 4],
    [0, 9, 9, 0],
]

SEATING_PLANS_DIR = os.path.join(os.path.dirname(__file__), "..", "seating_plans")

TOKEN_RE = re.compile(r"^[a-z][a-z0-9]*$")


class SeatingPlanError(Exception):
    """A seating plan file does not match the chamber structure."""


def expected_blocks(row):
    """Block sizes of a chamber row, zero-sized aisle blocks dropped."""
    return [size for size in row if size > 0]


def parse_plan_file(slug, path):
    """Parse a seat grid file into rows of seat tokens (screen order).

    Returns a list of (row_number, seat_in_row, party) where party is None
    for an empty seat.
    """
    with open(path, encoding="utf-8") as handle:
        lines = [
            line.strip() for line in handle
            if line.strip() and not line.strip().startswith("#")
        ]

    if len(lines) != len(CHAMBER_ROWS):
        raise SeatingPlanError(
            f"{slug}: expected {len(CHAMBER_ROWS)} seat lines, found {len(lines)}"
        )

    seats = []
    for row_number, line in enumerate(lines, start=1):
        if row_number == 1:
            tokens = line.split()
            if len(tokens) != 1:
                raise SeatingPlanError(
                    f"{slug}: row 1 must be a single seat token (the speaker's party)"
                )
            token = tokens[0]
            if token != "-" and not TOKEN_RE.match(token):
                raise SeatingPlanError(
                    f"{slug}: row 1 seat 1: invalid token '{token}'"
                )
            if token not in PARTY_COLORS and token != "-":
                print(f"  warning: {slug}: unknown party '{token}', colored grey")
            seats.append((1, 1, None if token == "-" else token))
            continue

        blocks = [block.strip() for block in line.split("|")]
        if any(not block for block in blocks):
            raise SeatingPlanError(f"{slug}: row {row_number} has an empty block")

        wanted = expected_blocks(CHAMBER_ROWS[row_number - 1])
        if len(blocks) != len(wanted):
            raise SeatingPlanError(
                f"{slug}: row {row_number} has {len(blocks)} blocks separated by '|', "
                f"expected {len(wanted)}"
            )

        seat_in_row = 1
        for block_number, (block, size) in enumerate(zip(blocks, wanted), start=1):
            tokens = block.split()
            if len(tokens) != size:
                raise SeatingPlanError(
                    f"{slug}: row {row_number} block {block_number} has "
                    f"{len(tokens)} seats, expected {size}"
                )
            for token in tokens:
                if token != "-" and not TOKEN_RE.match(token):
                    raise SeatingPlanError(
                        f"{slug}: row {row_number} seat {seat_in_row}: "
                        f"invalid token '{token}'"
                    )
                if token not in PARTY_COLORS and token != "-":
                    print(f"  warning: {slug}: unknown party '{token}', colored grey")
                seats.append((row_number, seat_in_row, None if token == "-" else token))
                seat_in_row += 1

    occupied = sum(1 for _, _, party in seats if party is not None)
    if occupied != 200:
        print(
            f"  warning: {slug}: {occupied} occupied seats of 200 "
            "(199 MP seats plus the speaker's chair; leave '-' for vacancies)"
        )

    return seats


def update_plan_for_government(cursor, government_id, slug, seats):
    cursor.execute("DELETE FROM seating_plan_seats WHERE government_id = %s", (government_id,))
    for row_number, seat_in_row, party in seats:
        color = party_color(party) if party else None
        cursor.execute(
            """
            INSERT INTO seating_plan_seats
                (government_id, row_number, seat_in_row, party, party_color)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (government_id, row_number, seat_in_row, party, color),
        )


def main(args=None):
    print("Updating seating plans")
    conn, cursor = connectToDb()

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS seating_plan_seats (
            government_id INTEGER NOT NULL REFERENCES governments(id) ON DELETE CASCADE,
            row_number SMALLINT NOT NULL,
            seat_in_row SMALLINT NOT NULL,
            party TEXT,
            party_color TEXT,
            PRIMARY KEY (government_id, row_number, seat_in_row)
        )
        """
    )
    conn.commit()

    cursor.execute("SELECT id, slug FROM governments")
    governments = {slug: government_id for government_id, slug in cursor.fetchall()}

    plan_dir = os.path.normpath(SEATING_PLANS_DIR)
    found_slugs = set()
    failures = []
    for filename in sorted(os.listdir(plan_dir)):
        if not filename.endswith(".txt"):
            continue
        slug = filename[:-4]
        if slug not in governments:
            failures.append(f"{slug}: no government with this slug in the governments table")
            continue

        found_slugs.add(slug)
        try:
            seats = parse_plan_file(slug, os.path.join(plan_dir, filename))
        except SeatingPlanError as error:
            failures.append(str(error))
            continue

        update_plan_for_government(cursor, governments[slug], slug, seats)
        conn.commit()
        print(f"  {slug}: seating plan updated ({len(seats)} seats)")

    for slug in governments:
        if slug not in found_slugs:
            print(f"  warning: no seating plan file for government '{slug}'")

    cursor.close()
    conn.close()

    if failures:
        for failure in failures:
            print(f"  error: {failure}")
        raise SeatingPlanError(
            f"{len(failures)} seating plan file(s) failed validation; no changes applied for them"
        )

    print("Seating plans up to date")
