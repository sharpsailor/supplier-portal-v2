import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { seed } from "../src/seed";

// a separate database, dropped before and after
const url =
  process.env.TEST_MONGO_URL ?? "mongodb://127.0.0.1:27018/supplier_portal_test?directConnection=true";

beforeAll(async () => {
  await mongoose.connect(url);
  await mongoose.connection.dropDatabase();
  await seed("test-password");
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

const sign_in = (email: string, role: string, password = "test-password") =>
  request(app).post("/auth/login").send({ email, password, role });
const token_for = async (email: string, role: string) => (await sign_in(email, role)).body.token as string;

describe("sign in", () => {
  it("works for all three roles", async () => {
    for (const [email, role] of [
      ["buyer@maker.example.com", "buyer"],
      ["manager@maker.example.com", "manager"],
      ["priya@acme.example.com", "supplier"],
    ]) {
      const res = await sign_in(email, role);
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe(role);
    }
  });

  it("refuses a wrong password, user type or email", async () => {
    expect((await sign_in("priya@acme.example.com", "supplier", "nope")).status).toBe(401);
    expect((await sign_in("priya@acme.example.com", "manager")).status).toBe(401);
    expect((await sign_in("nobody@example.com", "buyer")).status).toBe(401);
  });

  it("rejects a query object in place of an email", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: { $ne: null }, password: "test-password", role: "buyer" });
    expect(res.status).toBe(400);
  });
});

describe("roles", () => {
  const suppliers = (token: string) =>
    request(app).get("/suppliers").set("Authorization", `Bearer ${token}`);

  it("lets buyer and manager list suppliers", async () => {
    expect((await suppliers(await token_for("buyer@maker.example.com", "buyer"))).status).toBe(200);
    expect((await suppliers(await token_for("manager@maker.example.com", "manager"))).body).toHaveLength(4);
  });

  it("refuses a supplier", async () => {
    expect((await suppliers(await token_for("priya@acme.example.com", "supplier"))).status).toBe(403);
  });

  it("refuses no token and a forged token", async () => {
    expect((await request(app).get("/suppliers")).status).toBe(401);
    expect((await suppliers(jwt.sign({ sub: "abc" }, "guessed-secret"))).status).toBe(401);
  });
});
