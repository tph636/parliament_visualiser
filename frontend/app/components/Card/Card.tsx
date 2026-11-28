import React from "react";
import { Link, useSearchParams } from "react-router";
import "./Card.css";
import type { Member } from "../../types/Member";
import { withGovernmentSearch } from "../../api";


// Props for Card component
type CardProps = {
  member: Member;
};

export default function Card({ member }: CardProps): React.ReactElement {
  const [searchParams] = useSearchParams();

  return (
    <Link
      to={withGovernmentSearch(`/kansanedustaja/${member.person_id}`, searchParams)}
      className="card"
      state={{ member }}
    >
      {member.image ? (
        <img
          loading="lazy"
          src={`${import.meta.env.VITE_BACKEND_API_URL}/images/low-res/${member.image}`}
          alt={`Edustajan ${member.firstname} ${member.lastname} kuva`}
          className="card-image"
          style={{
            border: `4px solid ${member.party_color}`,
          }}
        />
      ) : (
        <img
          loading="lazy"
          src="/portrait-placeholder.svg"
          alt={`Edustajalla ${member.firstname} ${member.lastname} ei virallista kuvaa`}
          className="card-image"
          style={{
            border: `4px solid ${member.party_color}`,
          }}
        />
      )}
      <div className="card-text">
        <h2>{member.firstname} {member.lastname}</h2>
        <p>{member.birth_year}</p>
        <p>{member.parliament_group}</p>
        <p>Välihuutoja: {member.valihuuto_count}</p>
        <p>Puheenvuoroja: {member.speech_count}</p>
      </div>
    </Link>
  );
}