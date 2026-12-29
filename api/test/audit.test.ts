import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { AuditLog, Company } from "../src/models";
import { seed } from "../src/seed";

const url =
  process.env.TEST_MONGO_URL ?? "mongodb://127.0.0.1:27018/supplier_portal_test?directConnection=true";

const tokens: Record<string, string> = {};
const get = (who: string, path: string) => request(app).get(path).set("Authorization", `Bearer ${tokens[who]}`);

beforeAll(async () => {
  await mongoose.connect(url);
  await mongoose.connection.dropDatabase();
  await AuditLog.init();
});
// three real changes, so there is a chain to check
beforeEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
  await seed("test-password");
  for (const [who, email, role] of [
    ["buyer", "buyer@maker.example.com", "buyer"],
    ["manager", "manager@maker.example.com", "manager"],
    ["priya", "priya@acme.example.com", "supplier"],
  ]) {
    tokens[who] = (await request(app).post("/auth/login").send({ email, role, password: "test-password" })).body.token;
  }
  for (const [name, status] of [["Cedar Castings", "approved"], ["Acme Brakes", "active"], ["Bolt Co", "blocked"]]) {
    const company = await Company.findOne({ name });
    await request(app).patch(`/suppliers/${company!.id}/status`).set("Authorization", `Bearer ${tokens.manager}`).send({ status });
  }
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

// straight into the database, the way someone tampering would
const raw = () => mongoose.connection.collection("audit_log");

describe("reading the audit log", () => {
  it("is newest first with names, and can be filtered and paged", async () => {
    const all = (await get("manager", "/audit")).body;
    expect(all.map((e: any) => [e.seq, e.who, e.what, e.to])).toEqual([
      [3, "manager", "Bolt Co", "blocked"],
      [2, "manager", "Acme Brakes", "active"],
      [1, "manager", "Cedar Castings", "approved"],
    ]);
    expect((await get("manager", `/audit?entity_id=${all[0].entity_id}`)).body).toHaveLength(1);
    expect((await get("manager", "/audit?limit=1&before=3")).body[0].seq).toBe(2);
  });

  it("is for the manager only, and cannot be changed through the API", async () => {
    for (const who of ["buyer", "priya"]) {
      expect((await get(who, "/audit")).status).toBe(403);
      expect((await get(who, "/audit/verify")).status).toBe(403);
    }
    const res = await request(app).delete("/audit").set("Authorization", `Bearer ${tokens.manager}`);
    expect(res.status).toBe(404);
  });
});

describe("verifying the chain", () => {
  it("passes when nothing was touched", async () => {
    expect((await get("manager", "/audit/verify")).body).toMatchObject({ valid: true, entries: 3 });
  });
  it("finds an edited entry", async () => {
    await raw().updateOne({ seq: 2 }, { $set: { to: "approved" } });
    expect((await get("manager", "/audit/verify")).body).toEqual({ valid: false, broken_at: 2 });
  });
  it("finds a removed entry", async () => {
    await raw().deleteOne({ seq: 2 });
    expect((await get("manager", "/audit/verify")).body).toEqual({ valid: false, broken_at: 2 });
  });
});
