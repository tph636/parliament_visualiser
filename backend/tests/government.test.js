const { PostgreSqlContainer } = require("@testcontainers/postgresql");
const { Client } = require("pg");
const supertest = require("supertest");
const { setup } = require("./setup");

let app;
let pool;
let container;

describe("/api/governments and government filtering", () => {
  jest.setTimeout(60000);

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();

    process.env.POSTGRES_HOST = container.getHost();
    process.env.POSTGRES_PORT = container.getPort().toString();
    process.env.POSTGRES_USER = container.getUsername();
    process.env.POSTGRES_PASSWORD = container.getPassword();
    process.env.POSTGRES_DB = container.getDatabase();

    app = require("../app");
    pool = require("../utils/dbUtils").pool;

    const client = new Client({
      host: container.getHost(),
      port: container.getPort(),
      database: container.getDatabase(),
      user: container.getUsername(),
      password: container.getPassword(),
    });

    await client.connect();
    await setup(client);
    await client.end();
  });

  afterAll(async () => {
    await pool.end();
    await container.stop();
  });

  it("should list all governments", async () => {
    const response = await supertest(app).get("/api/governments");
    expect(response.statusCode).toBe(200);
    expect(response.body.length).toBe(2);

    const orpo = response.body.find(g => g.slug === "orpo");
    expect(orpo).toBeDefined();
    expect(orpo.is_current).toBe(true);
    expect(parseInt(orpo.member_count, 10)).toBe(4);

    const marin = response.body.find(g => g.slug === "marin");
    expect(marin).toBeDefined();
    expect(marin.is_current).toBe(false);
    expect(marin.start_date_formatted).toBe("10.12.2019");
  });

  it("should default to the current government", async () => {
    const response = await supertest(app).get("/api/member_of_parliament/2");
    expect(response.statusCode).toBe(200);
    expect(response.body.valihuuto_count).toBe("1");
    expect(response.body.speech_count).toBe("1");
  });

  it("should filter members by government", async () => {
    const marin = await supertest(app).get("/api/member_of_parliament?government=marin");
    expect(marin.statusCode).toBe(200);
    expect(marin.body.length).toBe(4);

    // Only the marin-specific rows are counted for Mikko Laine
    const mikko = marin.body.find(m => m.person_id === 2);
    expect(parseInt(mikko.valihuuto_count, 10)).toBe(1);
    expect(parseInt(mikko.speech_count, 10)).toBe(0);

    // Anna has one marin speech
    const anna = marin.body.find(m => m.person_id === 1);
    expect(parseInt(anna.speech_count, 10)).toBe(1);
    expect(parseInt(anna.valihuuto_count, 10)).toBe(0);
  });

  it("should return seat numbers only for the current government", async () => {
    const orpo = await supertest(app).get("/api/member_of_parliament");
    expect(orpo.body.every(m => m.seat_number !== null)).toBe(true);

    const marin = await supertest(app).get("/api/member_of_parliament?government=marin");
    expect(marin.body.every(m => m.seat_number === null)).toBe(true);
  });

  it("should filter party statistics by government", async () => {
    const response = await supertest(app).get("/api/party/speeches?government=marin");
    expect(response.statusCode).toBe(200);

    const vihr = response.body.find(p => p.party === "vihr");
    expect(vihr).toBeDefined();
    expect(parseInt(vihr.total_speeches, 10)).toBe(1);
  });

  it("should filter member speeches by government", async () => {
    const response = await supertest(app).get("/api/speeches/1?q=vihreä&government=marin");
    expect(response.statusCode).toBe(200);
    expect(parseInt(response.body.total, 10)).toBe(1);
    expect(response.body.results[0].firstname).toBe("Anna");
  });

  it("should filter member valihuudot by government", async () => {
    const response = await supertest(app).get("/api/valihuudot/2/1?government=marin");
    expect(response.statusCode).toBe(200);
    expect(parseInt(response.body.total, 10)).toBe(1);
    expect(response.body.results[0].valihuuto).toBe("Riittää jo!");
  });

  it("should return 404 for an unknown government", async () => {
    const response = await supertest(app).get("/api/member_of_parliament?government=kekkonen");
    expect(response.statusCode).toBe(404);
  });
});
