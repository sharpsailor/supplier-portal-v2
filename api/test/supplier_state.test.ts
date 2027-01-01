import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { AuditLog, Company, supplier_states } from "../src/models";
import { seed } from "../src/seed";
import { move_error } from "../src/supplier_state";

const url =
  process.env.TEST_MONGO_URL ?? "mongodb://127.0.0.1:27018/supplier_portal_test?directConnection=true";

// written out from the brief, not copied from the code
const legal = [
  "candidate>approved",
  "candidate>blocked",
  "approved>active",
  "approved>blocked",
  "active>blocked",
];

describe("every move", () => {
  for (const from of supplier_states) {
    for (const to of supplier_states) {
      const ok = legal.includes(`${from}>${to}`);
      it(`${from} to ${to} is ${ok ? "allowed" : "rejected"}`, () => {
        expect(move_error(from, to) === null).toBe(ok);
      });
    }
  }
});

const token_for = async (email: string, role: string) =>
  (await request(app).post("/auth/login").send({ email, role, password: "test-password" })).body.token as string;
const id_of = async (name: string) => (await Company.findOne({ name }))!.id as string;
const change = (token: string, id: string, status: string) =>
  request(app).patch(`/suppliers/${id}/status`).set("Authorization", `Bearer ${token}`).send({ status });
const manager = () => token_for("manager@maker.example.com", "manager");
const status_of = async (name: string) => (await Company.findOne({ name }))!.status;

describe("changing a supplier's state", () => {
  // only these tests need the database: build it once, then reset the records between tests
  beforeAll(async () => {
    await mongoose.connect(url);
    await mongoose.connection.dropDatabase();
    await AuditLog.init();
  });
  beforeEach(async () => {
    vi.restoreAllMocks();
    for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
    await seed("test-password");
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  it("saves the change and chains the audit entries", async () => {
    const token = await manager();
    expect((await change(token, await id_of("Cedar Castings"), "approved")).status).toBe(200);
    expect((await change(token, await id_of("Acme Brakes"), "blocked")).status).toBe(200);
    expect(await status_of("Cedar Castings")).toBe("approved");

    const [first, second] = await AuditLog.find().sort({ seq: 1 });
    expect([first.from, first.to, first.seq]).toEqual(["candidate", "approved", 1]);
    expect(second.prev_hash).toBe(first.hash);
  });

  it("rejects an illegal move with a reason and changes nothing", async () => {
    const res = await change(await manager(), await id_of("Cedar Castings"), "active");
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("A supplier cannot move from candidate to active");
    expect(await status_of("Cedar Castings")).toBe("candidate");
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it("rejects an unknown state and an unknown supplier", async () => {
    const token = await manager();
    expect((await change(token, await id_of("Bolt Co"), "deleted")).status).toBe(400);
    expect((await change(token, "not-an-id", "blocked")).status).toBe(404);
  });

  it("is for the manager only", async () => {
    const id = await id_of("Acme Brakes");
    for (const [email, role] of [
      ["buyer@maker.example.com", "buyer"],
      ["priya@acme.example.com", "supplier"],
    ]) {
      expect((await change(await token_for(email, role), id, "blocked")).status).toBe(403);
    }
    expect(await status_of("Acme Brakes")).toBe("approved");
  });

  it("keeps the old state if the audit entry cannot be written", async () => {
    const token = await manager();
    vi.spyOn(AuditLog, "create").mockRejectedValue(new Error("disk full"));
    expect((await change(token, await id_of("Acme Brakes"), "blocked")).status).toBe(500);
    expect(await status_of("Acme Brakes")).toBe("approved");
  });

  it("applies only one of two identical requests sent together", async () => {
    const token = await manager();
    const id = await id_of("Acme Brakes");
    const results = await Promise.all([change(token, id, "blocked"), change(token, id, "blocked")]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it("tells the screen which moves are open for each supplier", async () => {
    const res = await request(app).get("/suppliers").set("Authorization", `Bearer ${await manager()}`);
    const moves = Object.fromEntries(res.body.map((c: { name: string; moves: string[] }) => [c.name, c.moves]));
    expect(moves["Cedar Castings"]).toEqual(["approved", "blocked"]);
    expect(moves["Delta Plastics"]).toEqual([]);
  });
});
