import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { AuditLog, Company, Part, Quote, Rfq } from "../src/models";
import { seed } from "../src/seed";

const url =
  process.env.TEST_MONGO_URL ?? "mongodb://127.0.0.1:27018/supplier_portal_test?directConnection=true";

const tokens: Record<string, string> = {};
const emails = {
  buyer: ["buyer@maker.example.com", "buyer"],
  manager: ["manager@maker.example.com", "manager"],
  priya: ["priya@acme.example.com", "supplier"],
  ravi: ["ravi@acme.example.com", "supplier"],
  bolt: ["sales@bolt.example.com", "supplier"],
};
type Who = keyof typeof emails;
const call = (who: Who, method: "get" | "post" | "put" | "patch", path: string, body?: object) =>
  request(app)[method](path).set("Authorization", `Bearer ${tokens[who]}`).send(body);
const id_of = async (name: string) => (await Company.findOne({ name }))!.id as string;

beforeAll(async () => {
  await mongoose.connect(url);
  await mongoose.connection.dropDatabase();
  await Promise.all([AuditLog.init(), Rfq.init(), Quote.init()]);
});
beforeEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
  await seed("test-password");
  for (const [who, [email, role]] of Object.entries(emails)) {
    const res = await request(app).post("/auth/login").send({ email, role, password: "test-password" });
    tokens[who] = res.body.token;
  }
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function create(...names: string[]) {
  const part_id = (await Part.findOne())!.id;
  const company_ids = await Promise.all(names.map(id_of));
  return call("buyer", "post", "/rfqs", { part_id, currency: "USD", company_ids });
}
async function open_rfq(...names: string[]) {
  const id = (await create(...names)).body._id as string;
  await call("buyer", "post", `/rfqs/${id}/submit`);
  await call("manager", "post", `/rfqs/${id}/approve`);
  await call("buyer", "post", `/rfqs/${id}/send`);
  return id;
}
const quote = (who: Who, id: string, price: number) =>
  call(who, "post", `/rfqs/${id}/quotes`, { total_unit_price: price });
const block = async (name: string) =>
  call("manager", "patch", `/suppliers/${await id_of(name)}/status`, { status: "blocked" });

describe("bid list rule", () => {
  it("takes approved and active suppliers", async () => {
    expect((await create("Acme Brakes", "Bolt Co")).status).toBe(201);
  });
  it("refuses candidate and blocked suppliers, and saves nothing", async () => {
    for (const name of ["Cedar Castings", "Delta Plastics"]) {
      expect((await create("Acme Brakes", name)).status).toBe(409);
    }
    const id = (await create("Acme Brakes")).body._id;
    const res = await call("buyer", "put", `/rfqs/${id}/bid-list`, { company_ids: [await id_of("Cedar Castings")] });
    expect(res.status).toBe(409);
    expect(await Rfq.countDocuments()).toBe(1);
  });
});

describe("approval flow", () => {
  it("goes draft, approval, approved, open with a 21 day deadline", async () => {
    const id = (await create("Acme Brakes")).body._id;
    expect((await call("buyer", "post", `/rfqs/${id}/send`)).status).toBe(409);
    expect((await call("buyer", "post", `/rfqs/${id}/submit`)).body.status).toBe("awaiting_approval");
    expect((await call("buyer", "post", `/rfqs/${id}/approve`)).status).toBe(403);
    expect((await call("manager", "post", `/rfqs/${id}/reject`)).body.status).toBe("draft");
    await call("buyer", "post", `/rfqs/${id}/submit`);
    expect((await call("manager", "post", `/rfqs/${id}/approve`)).body.status).toBe("approved");
    const sent = (await call("buyer", "post", `/rfqs/${id}/send`)).body;
    expect(sent.status).toBe("open");
    const days = (Date.parse(sent.deadline_at) - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(21);
    expect(await AuditLog.countDocuments({ entity: "rfq" })).toBe(6);
  });

  it("will not send to a supplier blocked after approval, and lets the buyer redo the list", async () => {
    const id = (await create("Acme Brakes", "Bolt Co")).body._id;
    await call("buyer", "post", `/rfqs/${id}/submit`);
    await call("manager", "post", `/rfqs/${id}/approve`);
    await block("Bolt Co");
    expect((await call("buyer", "post", `/rfqs/${id}/send`)).status).toBe(409);
    const res = await call("buyer", "put", `/rfqs/${id}/bid-list`, { company_ids: [await id_of("Acme Brakes")] });
    expect(res.body.status).toBe("draft");
  });
});

describe("quotes", () => {
  it("keeps every version, shared by the company's users", async () => {
    const id = await open_rfq("Acme Brakes");
    expect((await quote("priya", id, 120)).body.version).toBe(1);
    expect((await quote("ravi", id, 112)).body.version).toBe(2);
    const seen = (await call("priya", "get", `/rfqs/${id}/quotes`)).body;
    expect(seen.map((q: any) => q.lines[0].total_unit_price)).toEqual([120, 112]);
  });

  it("gives two quotes sent at the same moment two versions", async () => {
    const id = await open_rfq("Acme Brakes");
    const results = await Promise.all([quote("priya", id, 100), quote("ravi", id, 101)]);
    expect(results.map((r) => r.body.version).sort()).toEqual([1, 2]);
  });

  it("shows a supplier only their own, and never the bid list", async () => {
    const id = await open_rfq("Acme Brakes", "Bolt Co");
    await quote("priya", id, 120);
    await quote("bolt", id, 99);
    expect((await call("bolt", "get", `/rfqs/${id}/quotes`)).body).toHaveLength(1);
    expect((await call("buyer", "get", `/rfqs/${id}/quotes`)).body).toHaveLength(2);
    expect((await call("bolt", "get", `/rfqs/${id}`)).body.invitations).toBeUndefined();
    expect((await call("bolt", "get", "/rfqs")).body[0].invitations).toBeUndefined();
  });

  it("hides an RFQ from a supplier who is not invited, or before it is sent", async () => {
    const id = await open_rfq("Acme Brakes");
    for (const path of [`/rfqs/${id}`, `/rfqs/${id}/quotes`]) {
      expect((await call("bolt", "get", path)).status).toBe(404);
    }
    expect((await quote("bolt", id, 1)).status).toBe(404);
    const draft = (await create("Acme Brakes")).body._id;
    expect((await call("priya", "get", `/rfqs/${draft}`)).status).toBe(404);
    expect((await call("priya", "get", "/rfqs")).body).toHaveLength(1);
  });

  it("refuses a blocked supplier, keeping earlier quotes for the buyer", async () => {
    const id = await open_rfq("Acme Brakes");
    await quote("priya", id, 120);
    await block("Acme Brakes");
    expect((await quote("priya", id, 90)).status).toBe(403);
    expect((await call("buyer", "get", `/rfqs/${id}/quotes`)).body).toHaveLength(1);
    expect((await call("buyer", "get", `/rfqs/${id}`)).body.invitations[0].status).toBe("blocked");
  });

  it("refuses a quote after the deadline", async () => {
    const id = await open_rfq("Acme Brakes");
    await Rfq.updateOne({ _id: id }, { deadline_at: new Date(Date.now() - 1000) });
    expect((await quote("priya", id, 120)).status).toBe(409);
  });
});
