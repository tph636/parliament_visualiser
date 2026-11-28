const speechRouter = require('express').Router();
const { fetchAll, fetchFirst } = require('../utils/dbUtils');
const { resolveGovernment } = require('../utils/governments');

// Search speeches within one government (?government=slug, default current)
speechRouter.get('', async (request, response) => {
  const { q, page = 1 } = request.query;

  if (!q || q.trim() === '') {
    return response.status(400).json({ error: 'Missing search query' });
  }

  try {
    const government = await resolveGovernment(request.query.government);

    const pageNumber = parseInt(page) || 1;
    const limit = 1;
    const offset = (pageNumber - 1) * limit;

    // Page and total count are independent — fetch them in parallel
    const [speeches, countResult] = await Promise.all([
      fetchAll(
        `
      SELECT
        id,
        timestamp,
        firstname,
        lastname,
        content,
        date,
        TO_CHAR(date, 'DD.MM.YYYY') AS formatted_date,
        ptk_num,
        ts_rank(search_vector, plainto_tsquery('finnish', $1)) AS rank
      FROM speeches
      WHERE search_vector @@ plainto_tsquery('finnish', $1)
        AND government_id = $2
      ORDER BY date DESC, rank DESC
      LIMIT $3 OFFSET $4;
      `,
        [q, government.id, limit, offset]
      ),
      fetchFirst(
        `
      SELECT COUNT(*) AS total
      FROM speeches
      WHERE search_vector @@ plainto_tsquery('finnish', $1)
        AND government_id = $2
      `,
        [q, government.id]
      )
    ]);

    const total = parseInt(countResult.total, 10);

    response.json({
      page: pageNumber,
      limit,
      total,
      results: speeches
    });
  } catch (err) {
    if (err.status === 404) {
      return response.status(404).json({ message: err.message });
    }
    console.error('Error:', err.message);
    response.status(500).send('Internal Server Error');
  }
});


// Search speeches of one member within one government
speechRouter.get('/:hetekaId', async (request, response) => {
  const { hetekaId } = request.params;
  const { q, page = 1 } = request.query;

  if (!q || q.trim() === '') {
    return response.status(400).json({ error: 'Missing search query' });
  }

  try {
    const government = await resolveGovernment(request.query.government);

    const pageNumber = parseInt(page) || 1;
    const limit = 1;
    const offset = (pageNumber - 1) * limit;

    // Page and total count are independent — fetch them in parallel
    const [speeches, countResult] = await Promise.all([
      fetchAll(
        `
      SELECT
        speeches.id,
        speeches.timestamp,
        speeches.firstname,
        speeches.lastname,
        speeches.content,
        speeches.date,
        TO_CHAR(speeches.date, 'DD.MM.YYYY') AS formatted_date,
        speeches.ptk_num,
        ts_rank(
          speeches.search_vector,
          plainto_tsquery('finnish', $2)
        ) AS rank
      FROM speeches
      JOIN government_members
        ON government_members.government_id = $3
       AND government_members.person_id = $1
       AND government_members.firstname = speeches.firstname
       AND government_members.lastname = speeches.lastname
      WHERE speeches.government_id = $3
        AND speeches.search_vector @@ plainto_tsquery('finnish', $2)
      ORDER BY speeches.date DESC, rank DESC
      LIMIT $4 OFFSET $5;
      `,
        [hetekaId, q, government.id, limit, offset]
      ),
      fetchFirst(
        `
      SELECT COUNT(*) AS total
      FROM speeches
      JOIN government_members
        ON government_members.government_id = $3
       AND government_members.person_id = $1
       AND government_members.firstname = speeches.firstname
       AND government_members.lastname = speeches.lastname
      WHERE speeches.government_id = $3
        AND speeches.search_vector @@ plainto_tsquery('finnish', $2)
      `,
        [hetekaId, q, government.id]
      )
    ]);

    const total = parseInt(countResult.total, 10);

    response.json({
      hetekaId,
      page: pageNumber,
      limit,
      total,
      results: speeches
    });
  } catch (err) {
    if (err.status === 404) {
      return response.status(404).json({ message: err.message });
    }
    console.error('Error:', err.message);
    response.status(500).send('Internal Server Error');
  }
});

module.exports = speechRouter;
