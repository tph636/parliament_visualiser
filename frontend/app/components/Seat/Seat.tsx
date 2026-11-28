import './Seat.css';
import React from 'react';

type SeatProps = {
  color: string;
  type: string;
  style?: React.CSSProperties;
  highlighted?: boolean;
  onMouseEnter?: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
  onMouseLeave?: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void;
};

const Seat = ({ color, type, style, highlighted, onMouseEnter, onMouseLeave }: SeatProps) => {

  return (
    <div
      className={`${type}${highlighted ? " highlighted" : ""}`}
      style={{ backgroundColor: color, ...style }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
    </div>
  );
}

export default Seat;
