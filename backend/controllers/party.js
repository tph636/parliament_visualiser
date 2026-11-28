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
        ON v.firstname = gm.firstname
       AND v.lastname = gm.lastname
       AND v.government_id = gm.government_id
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
        ON s.firstname = gm.firstname
       AND s.lastname = gm.lastname
       AND s.government_id = gm.government_id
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
