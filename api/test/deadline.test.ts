import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { load_clock } from "../src/clock";
import { send_due_mail, type Send } from "../src/mail_service";
import { AuditLog, Company, Job, Part, Quote, Rfq } from "../src/models";
import { seed } from "../src/seed";

const url =
  process.env.TEST_MONGO_URL ?? "mongodb://127.0.0.1:27018/supplier_portal_test?directConnection=true";

// the clock route exists only when switched on, and the app reads that as it loads
process.env.CLOCK_CONTROLS = "true";
const { app } = await import("../src/app");

const tokens: Record<string, string> = {};
const call = (who: string, method: "get" | "post", path: string, body?: object) =>
  request(app)[method](path).set("Authorization", `Bearer ${tokens[who]}`).send(body);
const advance = (hours: number) => call("manager", "post", "/clock/advance", { hours });

let sent: { to: string[]; subject: string }[] = [];
const outbox: Send = async (message) => void sent.push(message);
const flush = async () => {
  await send_due_mail(outbox);
  return sent;
};

beforeAll(async () => {
  await mongoose.connect(url);
  await mongoose.connection.dropDatabase();
  await Promise.all([AuditLog.init(), Rfq.init(), Quote.init(), Job.init()]);
});
beforeEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
  await load_clock();
  await seed("test-password");
  for (const [who, email, role] of [
    ["buyer", "buyer@maker.example.com", "buyer"],
    ["manager", "manager@maker.example.com", "manager"],
    ["priya", "priya@acme.example.com", "supplier"],
  ]) {
    tokens[who] = (await request(app).post("/auth/login").send({ email, role, password: "test-password" })).body.token;
  }
  sent = [];
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

/** An RFQ sent to Acme and Bolt: it closes in 21 days. */
async function open_rfq() {
  const part_id = (await Part.findOne())!.id;
  const companies = await Company.find({ name: { $in: ["Acme Brakes", "Bolt Co"] } });
  const id = (await call("buyer", "post", "/rfqs", { part_id, currency: "USD", company_ids: companies.map((c) => c.id) })).body._id;
  await call("buyer", "post", `/rfqs/${id}/submit`);
  await call("manager", "post", `/rfqs/${id}/approve`);
  await call("buyer", "post", `/rfqs/${id}/send`);
  return id as string;
}
const day = 24;

describe("deadline and simulated clock", () => {
  it("mails each invited company separately when the RFQ is sent", async () => {
    await open_rfq();
    const invites = (await flush()).filter((m) => m.subject.includes("request for quotation"));
    expect(invites.map((m) => m.to.sort()).sort()).toEqual([
      ["priya@acme.example.com", "ravi@acme.example.com"],
      ["sales@bolt.example.com"],
    ]);
  });

  it("reminds only companies without a quote, once, in the last 24 hours", async () => {
    const id = await open_rfq();
    await call("priya", "post", `/rfqs/${id}/quotes`, { total_unit_price: 10 });
    await flush();
    sent = [];

    await advance(19 * day);
    expect(await flush()).toEqual([]);
    await advance(day + 1);
    await advance(1);
    expect((await flush()).map((m) => m.to)).toEqual([["sales@bolt.example.com"]]);
  });

  it("closes at the deadline, records it, and refuses a late quote", async () => {
    const id = await open_rfq();
    await advance(21 * day + 1);
    expect((await Rfq.findById(id))!.status).toBe("closed");
    expect((await AuditLog.findOne({ action: "rfq_closed" }))!.actor_id).toBeNull();
    // the sign-in still works: it runs on real time
    expect((await call("priya", "post", `/rfqs/${id}/quotes`, { total_unit_price: 10 })).status).toBe(409);
  });

  it("refuses a late quote even before the background job has closed the RFQ", async () => {
    const id = await open_rfq();
    await Rfq.updateOne({ _id: id }, { deadline_at: new Date(Date.now() - 1000) });
    expect((await call("priya", "post", `/rfqs/${id}/quotes`, { total_unit_price: 10 })).status).toBe(409);
    expect((await Rfq.findById(id))!.status).toBe("open");
  });

  it("keeps a mail that could not be sent and sends it later", async () => {
    await open_rfq();
    await send_due_mail(async () => {
      throw new Error("mail server down");
    });
    expect(await Job.countDocuments({ type: "mail", status: "pending", attempts: 1 })).toBeGreaterThan(0);
    expect(await flush()).toEqual([]); // not due yet
    await Job.updateMany({ status: "pending" }, { run_at: new Date() });
    expect((await flush()).length).toBeGreaterThan(0);
  });

  it("lets only the manager move the clock, and only forward", async () => {
    expect((await call("buyer", "post", "/clock/advance", { hours: 1 })).status).toBe(403);
    expect((await advance(-5)).status).toBe(400);
  });
});
