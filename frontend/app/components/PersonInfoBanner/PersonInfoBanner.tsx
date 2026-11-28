import "./PersonInfoBanner.css";
import type { Member } from "../../types/Member";

type PersonInfoProps = {
  member: Member;
};

const PersonInfo = ({ member }: PersonInfoProps) => {
  return (
    <div className="member-section">
      <div className="member-info">
        {member.image ? (
          <img
            src={`${import.meta.env.VITE_BACKEND_API_URL}/images/high-res/${member.image}`}
            alt={`Edustajan ${member.firstname} ${member.lastname} kuva`}
            className="member-image"
            style={{
              border: `4px solid ${member.party_color}`
            }}
          />
        ) : (
          <img
            src="/portrait-placeholder.svg"
            alt={`Edustajalla ${member.firstname} ${member.lastname} ei virallista kuvaa`}
            className="member-image"
            style={{ border: `4px solid ${member.party_color}` }}
          />
        )}
        <div className="member-info-text">
          <h2>{member.firstname} {member.lastname}</h2>
          <p>{member.parliament_group}</p>
          <p>Välihuutoja: {member.valihuuto_count}</p>
          <p>Puheenvuoroja: {member.speech_count}</p>
        </div>
      </div>
    </div>

  );
}

export default PersonInfo;
