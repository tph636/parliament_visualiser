const { PostgreSqlContainer } = require("@testcontainers/postgresql");
const { Client } = require("pg");
const supertest = require("supertest");
const { setup } = require("./setup");

let app;
let pool;
let container;

describe("API cache", () => {
  jest.setTimeout(60000); // Give Docker container time to start

  beforeAll(async () => {
    // Start PostgreSQL container with default env values
    container = await new PostgreSqlContainer("postgres:16").start();

    // Map container values to env variables for dbUtils.js
    process.env.POSTGRES_HOST = container.getHost();
    process.env.POSTGRES_PORT = container.getPort().toString();
    process.env.POSTGRES_USER = container.getUsername();
    process.env.POSTGRES_PASSWORD = container.getPassword();
    process.env.POSTGRES_DB = container.getDatabase();
    process.env.CACHE_INVALIDATION_TOKEN = "test-token";

    // Load app and pool after env variables are set
    app = require("../app");
    pool = require("../utils/dbUtils").pool;

    // Create and connect a client manually to run setup
    const client = new Client({
      host: container.getHost(),
      port: container.getPort(),
      database: container.getDatabase(),
      user: container.getUsername(),
      password: container.getPassword(),
    });

    await client.connect();
    await setup(client); // Create and populate tables
    await client.end();
  });

  afterAll(async () => {
    await pool.end();
    await container.stop();
  });

  it("caches a GET response and serves the second request from cache", async () => {
    const first = await supertest(app).get("/api/governments");
    expect(first.statusCode).toBe(200);
    expect(first.headers["x-cache"]).toBe("MISS");

    const second = await supertest(app).get("/api/governments");
    expect(second.statusCode).toBe(200);
    expect(second.headers["x-cache"]).toBe("HIT");
    expect(second.body).toEqual(first.body);
  });

  it("keys entries by full URL, so query variants are cached separately", async () => {
    const current = await supertest(app).get("/api/party/valihuudot");
    expect(current.headers["x-cache"]).toBe("MISS");

    const marin = await supertest(app).get("/api/party/valihuudot?government=marin");
    expect(marin.headers["x-cache"]).toBe("MISS");

    const marinAgain = await supertest(app).get("/api/party/valihuudot?government=marin");
    expect(marinAgain.headers["x-cache"]).toBe("HIT");
    expect(marinAgain.body).toEqual(marin.body);
  });

  it("does not cache error responses", async () => {
    const first = await supertest(app).get("/api/party/valihuudot?government=unknown");
    expect(first.statusCode).toBe(404);

    const second = await supertest(app).get("/api/party/valihuudot?government=unknown");
    expect(second.statusCode).toBe(404);
    expect(second.headers["x-cache"]).toBe("MISS");
  });

  it("does not cache speech search (arbitrary user queries)", async () => {
    const first = await supertest(app).get("/api/speeches?q=ilmastonmuutos");
    expect(first.statusCode).toBe(200);
    expect(first.headers["x-cache"]).toBeUndefined();

    const second = await supertest(app).get("/api/speeches?q=ilmastonmuutos");
    expect(second.statusCode).toBe(200);
    expect(second.headers["x-cache"]).toBeUndefined();
  });

  it("rejects cache clearing without a valid token", async () => {
    const noToken = await supertest(app).post("/api/cache/clear");
    expect(noToken.statusCode).toBe(401);

    const wrongToken = await supertest(app)
      .post("/api/cache/clear")
      .set("x-cache-token", "wrong");
    expect(wrongToken.statusCode).toBe(401);
  });

  it("clears the cache when called with the configured token", async () => {
    // Start from a known empty cache (earlier tests may have warmed it)
    await supertest(app)
      .post("/api/cache/clear")
      .set("x-cache-token", "test-token");

    const warm = await supertest(app).get("/api/governments");
    expect(warm.headers["x-cache"]).toBe("MISS");
    const cached = await supertest(app).get("/api/governments");
    expect(cached.headers["x-cache"]).toBe("HIT");

    const cleared = await supertest(app)
      .post("/api/cache/clear")
      .set("x-cache-token", "test-token");
    expect(cleared.statusCode).toBe(200);
    expect(cleared.body.cleared).toBeGreaterThan(0);

    const afterClear = await supertest(app).get("/api/governments");
    expect(afterClear.headers["x-cache"]).toBe("MISS");
  });
});
