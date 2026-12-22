/*
https://medium.com/@sohail_saifi/why-your-unit-tests-are-a-complete-waste-of-time-and-what-to-do-about-it-50916ef5eecc
*/

async function createGovernmentsTable(client) {
  const sql = `
    CREATE TABLE IF NOT EXISTS governments (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE,
      is_current BOOLEAN NOT NULL DEFAULT FALSE
    );
  `;
  await client.query(sql);
}

async function createGovernmentMembersTable(client) {
  const sql = `
    CREATE TABLE IF NOT EXISTS government_members (
      government_id INTEGER NOT NULL REFERENCES governments(id) ON DELETE CASCADE,
      person_id INTEGER NOT NULL,
      firstname TEXT NOT NULL,
      lastname TEXT NOT NULL,
      party TEXT NOT NULL,
      party_color TEXT NOT NULL,
      minister BOOLEAN NOT NULL DEFAULT FALSE,
      image TEXT,
      valihuuto_count INTEGER NOT NULL DEFAULT 0,
      speech_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (government_id, person_id)
    );
  `;
  await client.query(sql);
}

async function createMemberTable(client) {
  const sql = `
    CREATE TABLE IF NOT EXISTS member_of_parliament (
      person_id INTEGER PRIMARY KEY,
      lastname VARCHAR(100),
      firstname VARCHAR(100),
      party TEXT,
      minister TEXT,
      birth_year INTEGER,
      birth_place TEXT,
      current_municipality TEXT,
      profession TEXT,
      parliament_group VARCHAR(100),
      education JSONB,
      work_history JSONB,
      minister_roles JSONB,
      current_committees JSONB,
      previous_committees JSONB,
      affiliations JSONB,
      gifts JSONB
    );
  `;
  await client.query(sql);
}

async function createValihuudotTable(client) {
  const sql = `
    CREATE TABLE IF NOT EXISTS valihuudot (
      firstname TEXT NOT NULL,
      lastname TEXT NOT NULL,
      valihuuto TEXT NOT NULL,
      ptk_num SMALLINT NOT NULL,
      ptk_year SMALLINT,
      date DATE NOT NULL,
      huuto_num SMALLINT NOT NULL,
      government_id INTEGER REFERENCES governments(id),
      speech_id INTEGER,
      doc_position INTEGER,
      person_id INTEGER,
      PRIMARY KEY (firstname, lastname, valihuuto, date, huuto_num)
    );
  `;
  await client.query(sql);
}

async function createSpeechesTable(client) {
  const sql = `
    CREATE TABLE IF NOT EXISTS speeches (
      id SERIAL PRIMARY KEY,
      timestamp TEXT NOT NULL,
      firstname TEXT NOT NULL,
      lastname TEXT NOT NULL,
      content TEXT NOT NULL,
      date DATE NOT NULL,
      ptk_num SMALLINT NOT NULL,
      ptk_year SMALLINT,
      government_id INTEGER REFERENCES governments(id),
      person_id INTEGER,
      search_vector tsvector
    );
  `;
  await client.query(sql);

  // Create trigger function for auto-updating search_vector
  await client.query(`
    CREATE OR REPLACE FUNCTION speeches_search_vector_update()
    RETURNS trigger AS $$
    BEGIN
      NEW.search_vector := to_tsvector('finnish', NEW.content);
      RETURN NEW;
    END
    $$ LANGUAGE plpgsql;
  `);

  // Create trigger
  await client.query(`
    DROP TRIGGER IF EXISTS tsvectorupdate ON speeches;
    CREATE TRIGGER tsvectorupdate
    BEFORE INSERT OR UPDATE ON speeches
    FOR EACH ROW EXECUTE FUNCTION speeches_search_vector_update();
  `);

  // Create GIN index for fast full-text search
  await client.query(`
    CREATE INDEX IF NOT EXISTS speeches_search_idx
    ON speeches
    USING GIN (search_vector);
  `);
}

async function populateGovernments(client) {
  const governments = [
    { slug: 'marin', name: 'Marinin hallitus', start_date: '2019-12-10', end_date: '2023-06-20', is_current: false },
    { slug: 'orpo', name: 'Orpon hallitus', start_date: '2023-06-20', end_date: null, is_current: true }
  ];

  for (const government of governments) {
    await client.query(`
      INSERT INTO governments (slug, name, start_date, end_date, is_current)
      VALUES ($1, $2, $3, $4, $5)
    `, [
      government.slug,
      government.name,
      government.start_date,
      government.end_date,
      government.is_current
    ]);
  }
}

async function populateGovernmentMembers(client) {
  // All four members sit in both governments; the current government has
  // seats. Counts mirror what the data pipeline precomputes.
  const counts = {
    1: { 1: [0, 1], 2: [1, 0], 3: [0, 0], 4: [0, 0] },
    2: { 1: [1, 2], 2: [1, 1], 3: [1, 1], 4: [0, 0] }
  };
  const members = [
    { person_id: 1, firstname: 'Anna', lastname: 'Korhonen', party: 'vihr', party_color: 'lightgreen', minister: false },
    { person_id: 2, firstname: 'Mikko', lastname: 'Laine', party: 'sd', party_color: 'red', minister: true },
    { person_id: 3, firstname: 'Jari', lastname: 'Virtanen', party: 'kok', party_color: 'blue', minister: false },
    { person_id: 4, firstname: 'Eero', lastname: 'Nieminen', party: 'kesk', party_color: 'green', minister: false }
  ];

  for (const governmentId of [1, 2]) {
    for (const [index, member] of members.entries()) {
      const [valihuudot, speeches] = counts[governmentId][member.person_id];
      await client.query(`
        INSERT INTO government_members (
          government_id, person_id, firstname, lastname,
          party, party_color, minister, image,
          valihuuto_count, speech_count
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT DO NOTHING
      `, [
        governmentId,
        member.person_id,
        member.firstname,
        member.lastname,
        member.party,
        member.party_color,
        member.minister,
        `${member.firstname.toLowerCase()}.jpg`,
        valihuudot,
        speeches
      ]);
    }
  }
}

async function populateMembers(client) {
  const members = [
    {
      person_id: 1,
      firstname: 'Anna',
      lastname: 'Korhonen',
      party: 'vihr',
      minister: 'f',
      birth_year: 1975,
      parliament_group: 'Green'
    },
    {
      person_id: 2,
      firstname: 'Mikko',
      lastname: 'Laine',
      party: 'sd',
      minister: 't',
      birth_year: 1968,
      parliament_group: 'Social Democratic'
    },
    {
      person_id: 3,
      firstname: 'Jari',
      lastname: 'Virtanen',
      party: 'kok',
      minister: 'f',
      birth_year: 1982,
      parliament_group: 'National Coalition'
    },
    {
      person_id: 4,
      firstname: 'Eero',
      lastname: 'Nieminen',
      party: 'kesk',
      minister: 'f',
      birth_year: 1990,
      parliament_group: 'Centre'
    }
  ];

  for (const member of members) {
    await client.query(`
      INSERT INTO member_of_parliament (
        person_id, lastname, firstname, party, minister, birth_year, parliament_group
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [
      member.person_id,
      member.lastname,
      member.firstname,
      member.party,
      member.minister,
      member.birth_year,
      member.parliament_group
    ]);
  }
}

async function populateValihuudot(client) {
  // Current government (id 2) holds the base data; the marin government
  // (id 1) has its own rows for the government filtering tests. speech_id
  // points at the speech the huuto interrupted (speeches are inserted with
  // serial ids 1-5, in the order of populateSpeeches); it is NULL when the
  // huuto was not linked to any speech.
  // person_id is set on the current-government rows (id-based join path) and
  // left NULL on the marin row (name-based fallback path), so the tests
  // exercise both.
  const huudot = [
    { firstname: 'Anna', lastname: 'Korhonen', valihuuto: 'Hyvä idea!', ptk_num: 12, ptk_year: 2024, date: '2024-05-01', huuto_num: 1, government_id: 2, speech_id: 2, doc_position: 100, person_id: 1 },
    { firstname: 'Mikko', lastname: 'Laine', valihuuto: 'Epärealistista!', ptk_num: 12, ptk_year: 2024, date: '2024-05-01', huuto_num: 1, government_id: 2, speech_id: 1, doc_position: 50, person_id: 2 },
    { firstname: 'Jari', lastname: 'Virtanen', valihuuto: 'Kannatetaan!', ptk_num: 13, ptk_year: 2024, date: '2024-06-02', huuto_num: 1, government_id: 2, speech_id: 4, doc_position: 70, person_id: 3 },
    { firstname: 'Mikko', lastname: 'Laine', valihuuto: 'Riittää jo!', ptk_num: 7, ptk_year: 2021, date: '2021-03-03', huuto_num: 1, government_id: 1, speech_id: null, doc_position: null, person_id: null }
  ];

  for (const huuto of huudot) {
    await client.query(`
      INSERT INTO valihuudot (
        firstname, lastname, valihuuto,
        ptk_num, ptk_year, date, huuto_num, government_id, speech_id, doc_position, person_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT DO NOTHING
    `, [
      huuto.firstname,
      huuto.lastname,
      huuto.valihuuto,
      huuto.ptk_num,
      huuto.ptk_year,
      huuto.date,
      huuto.huuto_num,
      huuto.government_id,
      huuto.speech_id,
      huuto.doc_position,
      huuto.person_id
    ]);
  }
}

async function populateSpeeches(client) {
  const speeches = [
    {
      timestamp: '10:15:00',
      firstname: 'Anna',
      lastname: 'Korhonen',
      content: 'Tämä on ympäristöasioiden puheenvuoro. Ilmastonmuutos on vakava ongelma.',
      date: '2024-05-01',
      ptk_num: 12,
      government_id: 2,
      person_id: 1
    },
    {
      timestamp: '10:30:00',
      firstname: 'Mikko',
      lastname: 'Laine',
      content: 'Sosiaaliturvaa on parannettava. Työttömyys on kasvussa.',
      date: '2024-05-01',
      ptk_num: 12,
      government_id: 2,
      person_id: 2
    },
    {
      timestamp: '11:00:00',
      firstname: 'Jari',
      lastname: 'Virtanen',
      content: 'Talouspolitiikka vaatii vastuullisuutta. Budjetti on tasapainotettava.',
      date: '2024-06-02',
      ptk_num: 13,
      government_id: 2,
      person_id: 3
    },
    {
      timestamp: '11:15:00',
      firstname: 'Anna',
      lastname: 'Korhonen',
      content: 'Uusiutuvat energiat ovat tulevaisuus. Vihreä siirtymä on välttämätön.',
      date: '2024-06-02',
      ptk_num: 13,
      government_id: 2,
      person_id: 1
    },
    {
      // person_id left NULL on purpose: exercises the name-based fallback.
      timestamp: '12:00:00',
      firstname: 'Anna',
      lastname: 'Korhonen',
      content: 'Ilmastotavoitteet on saavutettava. Vihreä siirtymä jatkuu.',
      date: '2021-04-01',
      ptk_num: 20,
      government_id: 1,
      person_id: null
    }
  ];

  for (const speech of speeches) {
    await client.query(`
      INSERT INTO speeches (
        timestamp, firstname, lastname, content, date, ptk_num, government_id, person_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [
      speech.timestamp,
      speech.firstname,
      speech.lastname,
      speech.content,
      speech.date,
      speech.ptk_num,
      speech.government_id,
      speech.person_id
    ]);
  }
}

async function createSeatingPlanSeatsTable(client) {
  const sql = `
    CREATE TABLE IF NOT EXISTS seating_plan_seats (
      government_id INTEGER NOT NULL REFERENCES governments(id) ON DELETE CASCADE,
      row_number SMALLINT NOT NULL,
      seat_in_row SMALLINT NOT NULL,
      party TEXT,
      party_color TEXT,
      PRIMARY KEY (government_id, row_number, seat_in_row)
    );
  `;
  await client.query(sql);
}

async function populateSeatingPlanSeats(client) {
  // A tiny excerpt of a hand-maintained seat grid: speaker (as a party
  // member), two occupied seats and one empty seat for each government.
  const seats = [
    { governmentId: 1, row: 1, seat: 1, party: 'kesk', color: 'green' },
    { governmentId: 1, row: 2, seat: 1, party: 'sd', color: 'red' },
    { governmentId: 1, row: 2, seat: 2, party: 'sd', color: 'red' },
    { governmentId: 1, row: 2, seat: 3, party: null, color: null },
    { governmentId: 2, row: 1, seat: 1, party: 'ps', color: 'cyan' },
    { governmentId: 2, row: 3, seat: 1, party: 'kok', color: 'blue' },
    { governmentId: 2, row: 3, seat: 2, party: 'ps', color: 'cyan' },
    { governmentId: 2, row: 3, seat: 3, party: null, color: null }
  ];

  for (const seat of seats) {
    await client.query(`
      INSERT INTO seating_plan_seats (
        government_id, row_number, seat_in_row, party, party_color
      )
      VALUES ($1, $2, $3, $4, $5)
    `, [
      seat.governmentId,
      seat.row,
      seat.seat,
      seat.party,
      seat.color
    ]);
  }
}

async function setup(client) {
  await createGovernmentsTable(client);
  await createGovernmentMembersTable(client);
  await createMemberTable(client);
  await createValihuudotTable(client);
  await createSpeechesTable(client);
  await createSeatingPlanSeatsTable(client);
  await populateGovernments(client);
  await populateGovernmentMembers(client);
  await populateMembers(client);
  await populateValihuudot(client);
  await populateSpeeches(client);
  await populateSeatingPlanSeats(client);
}

module.exports = { setup };
