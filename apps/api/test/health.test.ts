import { describe, it, expect, afterAll, beforeAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildServer } from "../src/server.js";
import { makeContext } from "./support.js";

describe("health endpoint", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = buildServer(makeContext().ctx);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("returns ok status", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok", service: "reviewpilot" });
  });
});
