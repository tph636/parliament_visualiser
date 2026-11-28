const { PostgreSqlContainer } = require("@testcontainers/postgresql");
const { Client } = require("pg");
const supertest = require("supertest");
const { setup } = require("./setup");

let app;
let pool;
let container;

describe("/api/seatingplan", () => {
  jest.setTimeout(60000); // Give Docker container time to start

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

  it("should return the current government's seating plan by default", async () => {
    const response = await supertest(app).get("/api/seatingplan");

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      { row_number: 1, seat_in_row: 1, party: "ps", party_color: "cyan" },
      { row_number: 3, seat_in_row: 1, party: "kok", party_color: "blue" },
      { row_number: 3, seat_in_row: 2, party: "ps", party_color: "cyan" },
      { row_number: 3, seat_in_row: 3, party: null, party_color: null }
    ]);
  });

  it("should return a specific government's seating plan", async () => {
    const response = await supertest(app).get("/api/seatingplan?government=marin");

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      { row_number: 1, seat_in_row: 1, party: "kesk", party_color: "green" },
      { row_number: 2, seat_in_row: 1, party: "sd", party_color: "red" },
      { row_number: 2, seat_in_row: 2, party: "sd", party_color: "red" },
      { row_number: 2, seat_in_row: 3, party: null, party_color: null }
    ]);
  });

  it("should return 404 for an unknown government", async () => {
    const response = await supertest(app).get("/api/seatingplan?government=unknown");

    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Unknown government: unknown");
  });
});
