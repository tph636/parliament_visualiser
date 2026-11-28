const seatingPlanRouter = require('express').Router();
const { fetchAll } = require('../utils/dbUtils');
const { resolveGovernment } = require('../utils/governments');

// Route to get the hand-maintained seating plan of a government
// (?government=slug, default current). Seats are stored by the data
// pipeline from the seat grid files in data_management/seating_plans.
seatingPlanRouter.get('', async (request, response) => {
  try {
    const government = await resolveGovernment(request.query.government);

    const seats = await fetchAll(`
      SELECT
        row_number,
        seat_in_row,
        party,
        party_color
      FROM seating_plan_seats
      WHERE government_id = $1
      ORDER BY row_number, seat_in_row
    `, [government.id]);

    response.json(seats);
  } catch (err) {
    if (err.status === 404) {
      return response.status(404).json({ message: err.message });
    }
    console.error('Error:', err.message);
    response.status(500).send('Internal Server Error');
  }
});

module.exports = seatingPlanRouter;
