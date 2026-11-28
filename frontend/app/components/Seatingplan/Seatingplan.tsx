import './Seatingplan.css';
import React, { useState, useMemo, useRef } from 'react';
import Seat from '../Seat/Seat';
import type { SeatingSeat } from "../../types/Seating";

const PLAN = [
  [1],
  [5, 3, 3, 5],
  [7, 4, 4, 7],
  [8, 5, 5, 8],
  [10, 6, 6, 10],
  [8, 7, 7, 8],
  [6, 8, 8, 7],
  [4, 9, 9, 4],
  [0, 9, 9, 0]
];

// Color of the speaker's seat and of seats with no assigned party (empty
// seats and governments whose plan has not been loaded into the database).
const SPEAKER_COLOR = "#9a94ad";
const EMPTY_SEAT_COLOR = "#ddd8e8";

// Positions of all 200 seats. Seats are identified by (rowNumber, seatInRow):
// rowNumber 1-9 top to bottom, seatInRow 1..N left to right on screen. This
// is the same convention as the seat grid files in
// data_management/seating_plans — keep the two in sync.
function computeSeatPositions() {
  let a = 3, b = 2.5;
  const seatWidth = 15 / 37;
  const gapWidth = seatWidth * 2;
  const margin = seatWidth * 0.2;

  const positions: {
    rowNumber: number;
    seatInRow: number;
    type: string;
    style: React.CSSProperties;
  }[] = [];

  PLAN.forEach((row, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const seatsInRow = row.reduce((sum, n) => sum + n, 0);
    let nthSeatInRow = 1;
    const seatsBeforeMiddle = row.length > 1 ? row[0] + row[1] : 0;

    for (let count = 0; count < seatsInRow; count++) {
      const seatFromMiddle = nthSeatInRow <= seatsBeforeMiddle
        ? Math.abs(nthSeatInRow - seatsBeforeMiddle) + 1
        : Math.abs(nthSeatInRow - seatsBeforeMiddle);

      const distFromMiddle = row[1] < seatFromMiddle
        ? gapWidth / 2 + seatWidth * seatFromMiddle + margin * seatFromMiddle
        : seatWidth * seatFromMiddle + margin * seatFromMiddle;

      const pointFromMiddle = ellipsePoint(a, b, distFromMiddle);
      const seat_x = nthSeatInRow <= seatsBeforeMiddle ? pointFromMiddle.x : -pointFromMiddle.x;
      const seat_y = pointFromMiddle.y;

      positions.push({
        rowNumber,
        seatInRow: nthSeatInRow,
        type: seatsInRow === 1 ? "chairman" : "seat",
        style: {
          position: "absolute",
          width: `${parseFloat(((seatWidth * 100) / 15).toFixed(4))}%`,
          left: `${parseFloat(
            (seatsInRow === 1 ? 50 : 50 + (seat_x * 100) / 15).toFixed(4)
          )}%`,
          top: `${parseFloat(
            (seatsInRow === 1 ? 10 : (seat_y * 100) / 10).toFixed(4)
          )}%`
        }
      });

      nthSeatInRow++;
    }

    const oldb = b;
    b += seatWidth + gapWidth / 2;
    a = a * b / oldb;
  });

  return positions;
}

// Calculate the X/Y coordinates of a point on an ellipse given arc distance
function ellipsePoint(a: number, b: number, arcLength: number) {
  function distance(x1: number, y1: number, x2: number, y2: number) {
    return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
  }

  function ellipseX(theta: number) {
    return a * Math.cos(theta);
  }

  function ellipseY(theta: number) {
    return b * Math.sin(theta);
  }

  function ellipseAngle(theta: number) {
    return Math.atan2(b * Math.cos(theta), -a * Math.sin(theta));
  }

  let theta = Math.PI / 2;
  let length = 0;
  const step = 0.001;

  while (length < arcLength) {
    const x1 = ellipseX(theta);
    const y1 = ellipseY(theta);
    theta += step;
    const x2 = ellipseX(theta);
    const y2 = ellipseY(theta);
    length += distance(x1, y1, x2, y2);
  }

  return { x: ellipseX(theta), y: ellipseY(theta), angle: ellipseAngle(theta) };
}

type SeatingplanProps = {
  seats: SeatingSeat[];
};

// The plan is the speaker's view: political left appears on the right side
// of the screen. The seat grid files are written to match this orientation.
const Seatingplan = ({ seats }: SeatingplanProps) => {
  const [hoveredParty, setHoveredParty] = useState<string | null>(null);
  const [infoboxPosition, setInfoboxPosition] = useState({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const positions = useMemo(() => computeSeatPositions(), []);

  const seatByPosition = useMemo(() => {
    const map = new Map<string, SeatingSeat>();
    for (const seat of seats) {
      map.set(`${seat.row_number}:${seat.seat_in_row}`, seat);
    }
    return map;
  }, [seats]);

  const partyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const seat of seats) {
      if (seat.party && seat.party !== "puh") {
        counts.set(seat.party, (counts.get(seat.party) || 0) + 1);
      }
    }
    return counts;
  }, [seats]);

  const seatMousePosition = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return { top: 0, left: 0 };
    const containerRect = containerRef.current.getBoundingClientRect();
    const seatRect = (event.target as HTMLDivElement).getBoundingClientRect();

    return {
      top: seatRect.top - containerRect.top - 10,
      left: seatRect.left - containerRect.left + seatRect.width / 2
    };
  };

  return (
    <div className="seating-plan" ref={containerRef}>
      {positions.map(({ rowNumber, seatInRow, type, style }) => {
        const seat = seatByPosition.get(`${rowNumber}:${seatInRow}`);

        if (type === "chairman") {
          return (
            <Seat
              key={`seat-${rowNumber}-${seatInRow}`}
              type="chairman"
              style={style}
              color={SPEAKER_COLOR}
            />
          );
        }

        const party = seat?.party ?? null;
        return (
          <Seat
            key={`seat-${rowNumber}-${seatInRow}`}
            type="seat"
            style={style}
            color={seat?.party_color || EMPTY_SEAT_COLOR}
            highlighted={hoveredParty === party}
            onMouseEnter={(e) => {
              if (!party) return;
              setHoveredParty(party);
              setInfoboxPosition(seatMousePosition(e));
            }}
            onMouseLeave={() => setHoveredParty(null)}
          />
        );
      })}

      {hoveredParty && (
        <div
          className="infobox"
          style={{
            top: `${infoboxPosition.top}px`,
            left: `${infoboxPosition.left}px`,
            transform: 'translateX(-50%) translateY(-100%)'
          }}
        >
          <p>{partyName(hoveredParty)}</p>
          <p>Kansanedustajia: {partyCounts.get(hoveredParty) ?? 0}</p>
        </div>
      )}
    </div>
  );
};

const PARTY_NAMES: Record<string, string> = {
  vas: "Vasemmistoliitto",
  sd: "Sosiaalidemokraattinen puolue",
  vihr: "Vihreä liitto",
  kesk: "Keskusta",
  r: "Ruotsalainen kansanpuolue",
  kd: "Kristillisdemokraatit",
  kok: "Kansallinen kokoomus",
  ps: "Perussuomalaiset",
  liik: "Liike Nyt",
  tv: "Eduskuntaryhmä Timo Vornanen",
  vkk: "Valta kuuluu kansalle"
};

function partyName(party: string): string {
  return PARTY_NAMES[party] || party;
}

export default Seatingplan;
