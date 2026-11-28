import './Seatingplan.css';
import React, { useState, useMemo, useRef } from 'react';
import Seat from '../Seat/Seat';
import type { Member } from "../../types/Member";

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

// Political left-to-right order of the parties in the chamber
const PARTY_ORDER = [
  "vas", "sd", "vihr", "kesk", "r", "kd", "kok", "ps", "liik", "tv"
];

// Positions of all 200 seats, indexed by seat number (0 is the speaker)
function computeSeatPositions() {
  let a = 3, b = 2.5;
  const seatWidth = 15 / 37;
  const gapWidth = seatWidth * 2;
  const margin = seatWidth * 0.2;

  const positions: { style: React.CSSProperties; type: string; x: number }[] = [];
  let seatIndex = -1;

  PLAN.forEach((row) => {
    const seatsInRow = row.reduce((sum, n) => sum + n, 0);
    seatIndex += seatsInRow;
    let currentSeatIndex = seatIndex;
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

      positions[currentSeatIndex] = {
        type: seatsInRow === 1 ? "chairman" : "seat",
        x: seat_x,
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
      };

      nthSeatInRow++;
      currentSeatIndex--;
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

type PartySeat = {
  party: string;
  party_color: string;
  seat_number: number;
};

// The chamber composition is the day the government took office. Parties form
// vertical bands in the political order used by the real chamber: the left
// wing on the right side of the screen (the plan is the speaker's view), each
// band sized to the party's seat count.
function allocatePartySeats(members: Member[], positions: { x: number }[]): PartySeat[] {
  const compositionMembers = members.filter((member) => member.present_at_start !== false);

  const counts = new Map<string, { color: string; count: number }>();
  for (const member of compositionMembers) {
    const entry = counts.get(member.party) || { color: member.party_color, count: 0 };
    entry.count += 1;
    counts.set(member.party, entry);
  }

  const parties = [...counts.entries()]
    .map(([party, { color, count }]) => ({ party, color, count }))
    .sort((a, b) => {
      const ia = PARTY_ORDER.indexOf(a.party);
      const ib = PARTY_ORDER.indexOf(b.party);
      return (ia === -1 ? PARTY_ORDER.length : ia) - (ib === -1 ? PARTY_ORDER.length : ib);
    });

  const totalSeats = 199; // seat 0 is the speaker
  const totalMembers = parties.reduce((sum, p) => sum + p.count, 0);

  if (totalMembers === 0) {
    return [];
  }

  // Fill seats from the right edge of the screen to the left, so the
  // leftmost-wing party occupies the right-hand band, like in the real chamber.
  const seatOrder = Array.from({ length: positions.length }, (_, i) => i)
    .filter((n) => n > 0 && positions[n])
    .sort((a, b) => positions[b].x - positions[a].x);

  const partySeats: PartySeat[] = [];
  let index = 0;
  for (const party of parties) {
    const seats = Math.min(party.count, totalSeats);
    for (let i = 0; i < seats && index < seatOrder.length; i++) {
      partySeats.push({ party: party.party, party_color: party.color, seat_number: seatOrder[index] });
      index++;
    }
  }
  return partySeats;
}

type SeatingplanProps = {
  members: Member[];
};

const Seatingplan = ({ members }: SeatingplanProps) => {
  const [hoveredParty, setHoveredParty] = useState<PartySeat | null>(null);
  const [infoboxPosition, setInfoboxPosition] = useState({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const positions = useMemo(() => computeSeatPositions(), []);

  const partySeats = useMemo(
    () => allocatePartySeats(members, positions),
    [members, positions]
  );

  const partyCountByParty = useMemo(() => {
    const counts = new Map<string, number>();
    for (const member of members) {
      if (member.present_at_start !== false) {
        counts.set(member.party, (counts.get(member.party) || 0) + 1);
      }
    }
    return counts;
  }, [members]);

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
      {positions[0] && (
        <Seat
          type={positions[0].type}
          style={positions[0].style}
          color="#9a94ad"
        />
      )}
      {partySeats.map(({ party, party_color, seat_number }) => (
        <Seat
          key={`party-seat-${seat_number}`}
          type="seat"
          style={positions[seat_number]?.style}
          color={party_color}
          highlighted={hoveredParty?.party === party}
          onMouseEnter={(e) => {
            setHoveredParty({ party, party_color, seat_number });
            setInfoboxPosition(seatMousePosition(e));
          }}
          onMouseLeave={() => setHoveredParty(null)}
        />
      ))}

      {hoveredParty && (
        <div
          className="infobox"
          style={{
            top: `${infoboxPosition.top}px`,
            left: `${infoboxPosition.left}px`,
            transform: 'translateX(-50%) translateY(-100%)'
          }}
        >
          <p>{partyName(hoveredParty.party)}</p>
          <p>Kansanedustajia: {partyCountByParty.get(hoveredParty.party)}</p>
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
  tv: "Eduskuntaryhmä Timo Vornanen"
};

function partyName(party: string): string {
  return PARTY_NAMES[party] || party;
}

export default Seatingplan;
