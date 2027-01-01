import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { NotReached, Unreadable, type DocService } from "../src/doc_service";
import { send_due_mail } from "../src/mail_service";
import { AuditLog, Company, Job, Part, Quote, Rfq } from "../src/models";
import { seed } from "../src/seed";
import { process_uploads, recover_interrupted } from "../src/worker";

const url =
  process.env.TEST_MONGO_URL ?? "mongodb://127.0.0.1:27018/supplier_portal_test?directConnection=true";

const tokens: Record<string, string> = {};
const call = (who: string, method: "get" | "post" | "put", path: string, body?: object) =>
  request(app)[method](path).set("Authorization", `Bearer ${tokens[who]}`).send(body);

const lines = [{ material: { value: null, confidence: 0, reasons: ["missing"] } }];
const working: DocService = { healthy: async () => true, extract: async () => ({ lines }) };
const down: DocService = { healthy: async () => false, extract: async () => Promise.reject(new Error("down")) };
const failing = (error: Error): DocService => ({ healthy: async () => true, extract: async () => Promise.reject(error) });

let rfq: string, file: string;
const job = async () => (await Job.findOne({ key: `extract:${file}` }))!;
const due_now = () => Job.updateMany({ status: "pending" }, { run_at: new Date() });
const supplier_sees = async () => (await call("priya", "get", `/rfqs/${rfq}/files`)).body[0];

beforeAll(async () => {
  process.env.FILE_DIR = await mkdtemp(join(tmpdir(), "portal-test-"));
  await mongoose.connect(url);
  await mongoose.connection.dropDatabase();
  await Promise.all([AuditLog.init(), Rfq.init(), Quote.init(), Job.init()]);
});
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
  const part_id = (await Part.findOne())!.id;
  const acme = (await Company.findOne({ name: "Acme Brakes" }))!.id;
  rfq = (await call("buyer", "post", "/rfqs", { part_id, currency: "USD", company_ids: [acme] })).body._id;
  await call("buyer", "post", `/rfqs/${rfq}/submit`);
  await call("manager", "post", `/rfqs/${rfq}/approve`);
  await call("buyer", "post", `/rfqs/${rfq}/send`);
  file = (
    await call("priya", "post", `/rfqs/${rfq}/files?name=cost.xlsx`)
      .set("Content-Type", "application/octet-stream")
      .send(Buffer.from("PK fake") as any)
  ).body._id;
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await rm(process.env.FILE_DIR!, { recursive: true, force: true });
});

describe("processing uploads", () => {
  it("stores what was read and marks the upload done", async () => {
    await process_uploads(working);
    expect((await supplier_sees()).status).toBe("done");
    expect((await call("buyer", "get", `/files/${file}/extraction`)).body.lines).toEqual(lines);
    expect((await call("priya", "get", `/files/${file}/extraction`)).status).toBe(403);
  });

  it("waits out an outage without using attempts, then finishes", async () => {
    for (let i = 0; i < 5; i++) await process_uploads(down);
    expect((await job()).attempts).toBe(0);
    expect(await supplier_sees()).toMatchObject({ status: "received", delayed: true });
    await process_uploads(working);
    expect((await job()).status).toBe("done");
  });

  it("counts the attempt when a file takes the service down, so it cannot retry for ever", async () => {
    for (let i = 0; i < 3; i++) {
      await due_now();
      let alive = true;
      await process_uploads({
        healthy: async () => alive,
        extract: async () => {
          alive = false;
          throw new Error("socket closed");
        },
      });
    }
    expect(await job()).toMatchObject({ status: "failed", attempts: 3 });
  });

  it("gives the attempt back only when the file never arrived", async () => {
    await process_uploads(failing(new NotReached("ECONNREFUSED")));
    expect(await job()).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("does not requeue work that was cut off after its last attempt", async () => {
    await Job.updateMany({}, { status: "processing", attempts: 3 });
    await recover_interrupted();
    expect((await job()).status).toBe("failed");
  });

  it("fails after three attempts, and the manager can retry", async () => {
    for (let i = 0; i < 3; i++) {
      await due_now();
      await process_uploads(failing(new Error("boom")));
    }
    expect((await job()).status).toBe("failed");
    const failed = (await call("manager", "get", "/jobs/failed")).body;
    expect(failed).toMatchObject([{ file: "cost.xlsx", company: "Acme Brakes", rfq: "RFQ-0001", attempts: 3 }]);
    expect((await call("buyer", "post", `/jobs/${failed[0]._id}/retry`)).status).toBe(403);
    await call("manager", "post", `/jobs/${failed[0]._id}/retry`);
    await process_uploads(working);
    expect((await job()).status).toBe("done");
  });

  it("mails the manager once, only when the last attempt fails", async () => {
    const mails: { to: string[]; subject: string; text: string }[] = [];
    const inbox = async () => {
      await send_due_mail(async (m) => void mails.push(m));
      return mails.filter((m) => m.subject.includes("could not be processed"));
    };
    for (let i = 0; i < 3; i++) {
      expect(await inbox()).toHaveLength(0);
      await due_now();
      await process_uploads(failing(new Error("boom")));
    }
    await process_uploads(working);
    const [mail, ...more] = await inbox();
    expect(more).toHaveLength(0);
    expect(mail.to).toEqual(["manager@maker.example.com"]);
    expect(mail.text).toContain("Supplier: Acme Brakes\nFile: cost.xlsx");
  });

  it("mails the manager when a restart cut off the last attempt, but not for an unreadable file", async () => {
    const queued = () => Job.countDocuments({ type: "mail", "payload.kind": "upload_failed" });
    await process_uploads(failing(new Unreadable("No cost breakdown table found")));
    expect(await queued()).toBe(0);
    await Job.updateMany({ type: "extract_workbook" }, { status: "processing", attempts: 3 });
    await recover_interrupted();
    expect(await queued()).toBe(1);
  });

  it("keeps a file name to one line, so it cannot add lines of its own to a mail", async () => {
    const name = `a.xlsx\nRetry at http://elsewhere\u2028\u202E${"x".repeat(300)}.xlsx`;
    const res = await call("priya", "post", `/rfqs/${rfq}/files?name=${encodeURIComponent(name)}`)
      .set("Content-Type", "application/octet-stream")
      .send(Buffer.from("PK fake") as any);
    expect(res.status).toBe(201);
    expect(res.body.original_name).not.toMatch(/[\p{Cc}\p{Cf}\u2028\u2029]/u);
    expect(res.body.original_name.length).toBeLessThanOrEqual(150);
    expect(res.body.original_name.endsWith(".xlsx")).toBe(true);
  });

  it("does not retry a file that cannot be read, and says why", async () => {
    await process_uploads(failing(new Unreadable("No cost breakdown table found")));
    expect((await job()).attempts).toBe(1);
    expect(await supplier_sees()).toMatchObject({ status: "failed", error: "No cost breakdown table found" });
  });
});

describe("buyer corrections", () => {
  const fix = (who: string, value: unknown) =>
    call(who, "put", `/files/${file}/corrections`, { line: 0, field: "material", value });

  it("keeps the original beside the correction and records it", async () => {
    await process_uploads(working);
    const res = await fix("buyer", 42);
    expect(res.body.lines[0].material).toMatchObject({ value: null, reasons: ["missing"], correction: { value: 42 } });
    expect((await AuditLog.findOne({ action: "field_corrected" }))!.to).toBe("42");
    expect((await call("manager", "get", "/audit/verify")).body.valid).toBe(true);
  });

  it("is for the buyer only, with a sensible value and an existing row", async () => {
    expect((await fix("buyer", 42)).status).toBe(404); // not processed yet
    await process_uploads(working);
    expect((await fix("manager", 42)).status).toBe(403);
    expect((await fix("priya", 42)).status).toBe(403);
    expect((await fix("buyer", -1)).status).toBe(400);
    expect((await fix("buyer", "forty")).status).toBe(400);
  });
});
