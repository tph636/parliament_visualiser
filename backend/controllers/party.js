const partyRouter = require('express').Router();
const { fetchAll } = require('../utils/dbUtils');
const { resolveGovernment } = require('../utils/governments');

partyRouter.get('/valihuudot', async (request, response) => {
  try {
    const government = await resolveGovernment(request.query.government);

    const parties = await fetchAll(`
      SELECT
        gm.party AS party,
        gm.party_color AS party_color,
        COUNT(v.valihuuto) AS total_valihuudot,
        COUNT(DISTINCT gm.person_id) AS member_count
      FROM government_members gm
      LEFT JOIN valihuudot v
        ON v.government_id = gm.government_id
       AND (
            v.person_id = gm.person_id
            OR (v.person_id IS NULL
                AND v.firstname = gm.firstname
                AND v.lastname = gm.lastname)
           )
      WHERE gm.government_id = $1
      GROUP BY gm.party, gm.party_color
      ORDER BY total_valihuudot DESC;
    `, [government.id]);

    response.json(parties);
  } catch (err) {
    if (err.status === 404) {
      return response.status(404).json({ message: err.message });
    }
    console.error('Error:', err);
    response.status(500).send('Internal Server Error');
  }
});


// Who interjects whose speeches: one row per (interjecting party,
// interrupted party) pair with the number of linked välihuudot.
partyRouter.get('/valihuudot-matrix', async (request, response) => {
  try {
    const government = await resolveGovernment(request.query.government);

    const pairs = await fetchAll(`
      SELECT
        shouter.party AS shouter_party,
        shouter.party_color AS shouter_party_color,
        target.party AS target_party,
        target.party_color AS target_party_color,
        COUNT(*)::int AS count
      FROM valihuudot v
      JOIN speeches s
        ON s.id = v.speech_id
      JOIN government_members shouter
        ON shouter.government_id = $1
       AND (
            v.person_id = shouter.person_id
            OR (v.person_id IS NULL
                AND shouter.firstname = v.firstname
                AND shouter.lastname = v.lastname)
           )
      JOIN government_members target
        ON target.government_id = $1
       AND (
            s.person_id = target.person_id
            OR (s.person_id IS NULL
                AND target.firstname = s.firstname
                AND target.lastname = s.lastname)
           )
      WHERE v.government_id = $1
      GROUP BY shouter.party, shouter.party_color, target.party, target.party_color
      ORDER BY count DESC;
    `, [government.id]);

    response.json(pairs);
  } catch (err) {
    if (err.status === 404) {
      return response.status(404).json({ message: err.message });
    }
    console.error('Error:', err);
    response.status(500).send('Internal Server Error');
  }
});


partyRouter.get('/speeches', async (request, response) => {
  try {
    const government = await resolveGovernment(request.query.government);

    const parties = await fetchAll(`
      SELECT
        gm.party AS party,
        gm.party_color AS party_color,
        COUNT(s.id) AS total_speeches,
        COUNT(DISTINCT gm.person_id) AS member_count
      FROM government_members gm
      LEFT JOIN speeches s
        ON s.government_id = gm.government_id
       AND (
            s.person_id = gm.person_id
            OR (s.person_id IS NULL
                AND s.firstname = gm.firstname
                AND s.lastname = gm.lastname)
           )
      WHERE gm.government_id = $1
      GROUP BY gm.party, gm.party_color
      ORDER BY total_speeches DESC;
    `, [government.id]);

    response.json(parties);
  } catch (err) {
    if (err.status === 404) {
      return response.status(404).json({ message: err.message });
    }
    console.error('Error:', err);
    response.status(500).send('Internal Server Error');
  }
});

module.exports = partyRouter;
