const memberOfParliamentRouter = require('express').Router();
const { fetchAll, fetchFirst } = require('../utils/dbUtils');
const { resolveGovernment } = require('../utils/governments');

// Route to get all members of a government (?government=slug, default current)
memberOfParliamentRouter.get('', async (request, response) => {
  try {
    const government = await resolveGovernment(request.query.government);

    const members = await fetchAll(`
      SELECT
        gm.person_id,
        gm.lastname,
        gm.firstname,
        gm.minister,
        gm.party,
        gm.party_color,
        gm.image,
        gm.seat_number,
        m.birth_year,
        m.parliament_group,

        COUNT(DISTINCT v.valihuuto) AS valihuuto_count,
        COUNT(DISTINCT s.id) AS speech_count

      FROM government_members gm
      LEFT JOIN member_of_parliament m
        ON m.person_id = gm.person_id
      LEFT JOIN valihuudot v
        ON v.firstname = gm.firstname
       AND v.lastname = gm.lastname
       AND v.government_id = gm.government_id
      LEFT JOIN speeches s
        ON s.firstname = gm.firstname
       AND s.lastname = gm.lastname
       AND s.government_id = gm.government_id

      WHERE gm.government_id = $1

      GROUP BY
        gm.person_id,
        gm.lastname,
        gm.firstname,
        gm.minister,
        gm.party,
        gm.party_color,
        gm.image,
        gm.seat_number,
        m.birth_year,
        m.parliament_group
    `, [government.id]);

    const updatedMembers = members.map(member => ({
      person_id: member.person_id,
      lastname: member.lastname,
      firstname: member.firstname,
      minister: member.minister,
      party: member.party,
      party_color: member.party_color,
      image: member.image,
      seat_number: member.seat_number,
      valihuuto_count: member.valihuuto_count,
      speech_count: member.speech_count,
      birth_year: member.birth_year,
      parliament_group: member.parliament_group
    }));

    response.json(updatedMembers);
  } catch (err) {
    if (err.status === 404) {
      return response.status(404).json({ message: err.message });
    }
    console.error('Error:', err.message);
    response.status(500).send('Internal Server Error');
  }
});


// Route to get more detailed information of a specific member of parliament by person_id
memberOfParliamentRouter.get('/:person_id', async (request, response) => {
  const { person_id } = request.params;

  try {
    const government = await resolveGovernment(request.query.government);

    // The member is returned even when not part of the selected government,
    // with zero counts and no seat in that case.
    const member = await fetchFirst(`
      SELECT
        m.person_id,
        m.lastname,
        m.firstname,
        m.minister,
        m.birth_year,
        m.birth_place,
        m.current_municipality,
        m.profession,
        m.parliament_group,
        m.education,
        m.work_history,
        m.minister_roles,
        m.current_committees,
        m.previous_committees,
        m.affiliations,
        m.gifts,

        gm.party,
        gm.party_color,
        gm.minister AS government_minister,
        gm.image,
        gm.seat_number,
        (gm.person_id IS NOT NULL) AS in_government,

        COUNT(DISTINCT v.valihuuto) AS valihuuto_count,
        COUNT(DISTINCT s.id) AS speech_count

      FROM member_of_parliament m
      LEFT JOIN government_members gm
        ON gm.person_id = m.person_id
       AND gm.government_id = $2
      LEFT JOIN valihuudot v
        ON v.firstname = m.firstname
       AND v.lastname = m.lastname
       AND v.government_id = $2
      LEFT JOIN speeches s
        ON s.firstname = m.firstname
       AND s.lastname = m.lastname
       AND s.government_id = $2

      WHERE m.person_id = $1

      GROUP BY
        m.person_id,
        gm.person_id,
        gm.party,
        gm.party_color,
        gm.minister,
        gm.image,
        gm.seat_number
    `, [person_id, government.id]);

    if (!member) {
      return response.status(404).json({ message: 'Member not found' });
    }

    const updatedMember = {
      person_id: member.person_id,
      lastname: member.lastname,
      firstname: member.firstname,
      party: member.party,
      minister: member.government_minister || member.minister === 't',
      in_government: member.in_government,

      birth_year: member.birth_year,
      birth_place: member.birth_place,
      current_municipality: member.current_municipality,
      profession: member.profession,
      parliament_group: member.parliament_group,
      education: member.education,
      work_history: member.work_history,
      minister_roles: member.minister_roles,
      current_committees: member.current_committees,
      previous_committees: member.previous_committees,
      affiliations: member.affiliations,
      gifts: member.gifts,

      party_color: member.party_color,
      image: member.image,
      seat_number: member.seat_number,

      valihuuto_count: member.valihuuto_count,
      speech_count: member.speech_count,
    };

    response.json(updatedMember);

  } catch (err) {
    if (err.status === 404) {
      return response.status(404).json({ message: err.message });
    }
    console.error('Error:', err.message);
    response.status(500).send('Internal Server Error');
  }
});

module.exports = memberOfParliamentRouter;
