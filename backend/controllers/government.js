const governmentRouter = require('express').Router();
const { fetchAll } = require('../utils/dbUtils');

// Route to list all supported governments
governmentRouter.get('', async (request, response) => {
  try {
    const governments = await fetchAll(`
      SELECT
        g.id,
        g.slug,
        g.name,
        g.start_date,
        g.end_date,
        g.is_current,
        TO_CHAR(g.start_date, 'DD.MM.YYYY') AS start_date_formatted,
        TO_CHAR(g.end_date, 'DD.MM.YYYY') AS end_date_formatted,
        COUNT(gm.person_id) AS member_count
      FROM governments g
      LEFT JOIN government_members gm ON gm.government_id = g.id
      GROUP BY g.id
      ORDER BY g.start_date DESC
    `);

    response.json(governments);
  } catch (err) {
    console.error('Error:', err.message);
    response.status(500).send('Internal Server Error');
  }
});

module.exports = governmentRouter;
