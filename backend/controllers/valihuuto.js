const valihuutoRouter = require('express').Router();
const { fetchAll, fetchFirst } = require('../utils/dbUtils');
const { resolveGovernment } = require('../utils/governments');

valihuutoRouter.get('/:person_id/:page', async (request, response) => {
  const { person_id, page } = request.params;
  const pageNumber = parseInt(page) || 1;
  const limit = 10;
  const offset = (pageNumber - 1) * limit;

  try {
    const government = await resolveGovernment(request.query.government);

    // Page and total count are independent — fetch them in parallel. Each
    // row carries the speech the välihuuto interrupted (speech_id is filled
    // in by the data pipeline's linking step; it is NULL when the huuto was
    // shouted outside any speech).
    const [valihuudot, countResult] = await Promise.all([
      fetchAll(`
        SELECT
          v.firstname,
          v.lastname,
          v.valihuuto,
          v.ptk_num,
          v.date,
          v.huuto_num,
          v.speech_id,
          s.firstname AS speech_firstname,
          s.lastname AS speech_lastname,
          s.content AS speech_content,
          TO_CHAR(s.date, 'DD.MM.YYYY') AS speech_date_formatted
        FROM
          valihuudot v
        INNER JOIN
          government_members gm
        ON
          gm.government_id = $2
          AND gm.person_id = $1
          AND (
               v.person_id = gm.person_id
               OR (v.person_id IS NULL
                   AND gm.firstname = v.firstname
                   AND gm.lastname = v.lastname)
              )
        LEFT JOIN speeches s
          ON s.id = v.speech_id
        WHERE
          v.government_id = $2
        ORDER BY
          v.date DESC, v.huuto_num ASC
        LIMIT $3 OFFSET $4
      `, [person_id, government.id, limit, offset]),
      fetchFirst(`
        SELECT COUNT(*) AS total
        FROM valihuudot v
        INNER JOIN government_members gm
        ON gm.government_id = $2
          AND gm.person_id = $1
          AND (
               v.person_id = gm.person_id
               OR (v.person_id IS NULL
                   AND gm.firstname = v.firstname
                   AND gm.lastname = v.lastname)
              )
        WHERE v.government_id = $2
      `, [person_id, government.id])
    ]);

    const total = parseInt(countResult.total, 10);

    response.json({
      person_id,
      page: pageNumber,
      results: valihuudot,
      total
    });
  } catch (err) {
    if (err.status === 404) {
      return response.status(404).json({ message: err.message });
    }
    console.error('Error:', err.message);
    response.status(500).send('Internal Server Error');
  }
});

module.exports = valihuutoRouter;
