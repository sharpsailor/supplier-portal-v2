import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { AuditLog, Company, Job, Part, Quote, Rfq, User } from "../src/models";
import { seed } from "../src/seed";

const url =
  process.env.TEST_MONGO_URL ?? "mongodb://127.0.0.1:27018/supplier_portal_test?directConnection=true";

const tokens: Record<string, string> = {};
const call = (who: string, method: "get" | "post" | "patch", path: string) =>
  request(app)[method](path).set("Authorization", `Bearer ${tokens[who]}`);
const upload = (who: string, rfq: string, name = "cost.xlsx", body = "PK fake workbook") =>
  call(who, "post", `/rfqs/${rfq}/files?name=${encodeURIComponent(name)}`)
    .set("Content-Type", "application/octet-stream")
    .send(Buffer.from(body));
const pin = { node_name: "gear", position: [1, 2, 3], text: "Wall looks thin" };

// Acme and Bolt are both invited to the same RFQ: the hardest case
let rfq: string, acme_id: string, bolt_id: string, acme_file: string;

beforeAll(async () => {
  process.env.FILE_DIR = await mkdtemp(join(tmpdir(), "portal-test-"));
  await mongoose.connect(url);
  await mongoose.connection.dropDatabase();
  await Promise.all([AuditLog.init(), Rfq.init(), Quote.init(), Job.init()]);
  await seed("test-password");
  for (const [who, email, role] of [
    ["buyer", "buyer@maker.example.com", "buyer"],
    ["manager", "manager@maker.example.com", "manager"],
    ["priya", "priya@acme.example.com", "supplier"],
    ["ravi", "ravi@acme.example.com", "supplier"],
    ["bolt", "sales@bolt.example.com", "supplier"],
  ]) {
    tokens[who] = (await request(app).post("/auth/login").send({ email, role, password: "test-password" })).body.token;
  }
  acme_id = (await Company.findOne({ name: "Acme Brakes" }))!.id;
  bolt_id = (await Company.findOne({ name: "Bolt Co" }))!.id;
  const part_id = (await Part.findOne())!.id;
  rfq = (await call("buyer", "post", "/rfqs").send({ part_id, currency: "USD", company_ids: [acme_id, bolt_id] })).body._id;
  await call("buyer", "post", `/rfqs/${rfq}/submit`);
  await call("manager", "post", `/rfqs/${rfq}/approve`);
  await call("buyer", "post", `/rfqs/${rfq}/send`);

  await call("priya", "post", `/rfqs/${rfq}/quotes`).send({ total_unit_price: 120 });
  acme_file = (await upload("priya", rfq)).body._id;
  await call("priya", "post", `/rfqs/${rfq}/comments`).send(pin);
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await rm(process.env.FILE_DIR!, { recursive: true, force: true });
});

describe("Bolt Co tries to reach Acme's data", () => {
  it("by URL: quotes, files and comments lists show nothing of Acme's", async () => {
    for (const what of ["quotes", "files", "comments"]) {
      const res = await call("bolt", "get", `/rfqs/${rfq}/${what}?company_id=${acme_id}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    }
  });

  it("by URL: Acme's file is not found", async () => {
    expect((await call("bolt", "get", `/files/${acme_file}`)).status).toBe(404);
  });

  it("by body: a quote and a comment naming Acme are saved as Bolt's", async () => {
    await call("bolt", "post", `/rfqs/${rfq}/quotes`).send({ total_unit_price: 99, company_id: acme_id });
    const comment = await call("bolt", "post", `/rfqs/${rfq}/comments`).send({ ...pin, company_id: acme_id });
    expect(comment.body.company_id).toBe(bolt_id);
    expect(await Quote.countDocuments({ company_id: acme_id })).toBe(1);
    expect((await call("priya", "get", `/rfqs/${rfq}/comments`)).body).toHaveLength(1);
  });

  it("without signing in: nothing", async () => {
    expect((await request(app).get(`/files/${acme_file}`)).status).toBe(401);
  });
});

describe("the people who should see it", () => {
  it("a colleague at Acme reads the file and comments", async () => {
    const res = await call("ravi", "get", `/files/${acme_file}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("cost.xlsx");
    expect((await call("ravi", "get", `/rfqs/${rfq}/comments`)).body).toHaveLength(1);
  });

  it("the buyer reads each thread separately and replies into one", async () => {
    await call("buyer", "post", `/rfqs/${rfq}/comments`).send({ ...pin, company_id: acme_id, text: "Noted" });
    const thread = (await call("buyer", "get", `/rfqs/${rfq}/comments?company_id=${acme_id}`)).body;
    expect(thread.map((c: any) => c.text)).toEqual(["Wall looks thin", "Noted"]);
    expect((await call("bolt", "get", `/rfqs/${rfq}/comments`)).body.map((c: any) => c.text)).not.toContain("Noted");
  });

  it("the manager reads but cannot comment", async () => {
    expect((await call("manager", "get", `/files/${acme_file}`)).status).toBe(200);
    expect((await call("manager", "post", `/rfqs/${rfq}/comments`).send({ ...pin, company_id: acme_id })).status).toBe(403);
  });
});

describe("uploads", () => {
  it("still lets an invited supplier comment after the RFQ closes", async () => {
    await Rfq.updateOne({ _id: rfq }, { status: "closed" });
    expect((await call("bolt", "post", `/rfqs/${rfq}/comments`).send(pin)).status).toBe(201);
    await Rfq.updateOne({ _id: rfq }, { status: "open" });
  });

  it("accepts only workbooks, and the file name never chooses the folder", async () => {
    expect((await upload("priya", rfq, "virus.exe")).status).toBe(400);
    expect((await upload("priya", rfq, "cost.xlsx", "not a zip")).status).toBe(400);
    const res = await upload("priya", rfq, "../../etc/passwd.xlsx");
    expect(res.body.original_name).toBe("passwd.xlsx");
    expect(res.body.path).toBeUndefined();
  });

  it("is refused once the company is blocked", async () => {
    await call("manager", "patch", `/suppliers/${bolt_id}/status`).send({ status: "blocked" });
    expect((await upload("bolt", rfq)).status).toBe(403);
    expect((await call("bolt", "post", `/rfqs/${rfq}/comments`).send(pin)).status).toBe(403);
    await Rfq.updateOne({ _id: rfq }, { status: "closed" });
    expect((await call("bolt", "post", `/rfqs/${rfq}/comments`).send(pin)).status).toBe(403);
    await Rfq.updateOne({ _id: rfq }, { status: "open" });
  });
});

/** Opens the event stream on a real port and returns a function that reads the next event. */
async function open_stream(who: string) {
  const server = app.listen(0);
  const { port } = server.address() as { port: number };
  const stop = new AbortController();
  const res = await fetch(`http://127.0.0.1:${port}/rfqs/${rfq}/files/events`, {
    headers: { authorization: `Bearer ${tokens[who]}` },
    signal: stop.signal,
  });
  const reader = res.body!.getReader();
  let buffer = "";
  return {
    status: res.status,
    async ended(): Promise<boolean> {
      for (;;) if ((await reader.read()).done) return true;
    },
    type: res.headers.get("content-type"),
    async next(): Promise<any[]> {
      while (!buffer.includes("\n\n")) buffer += new TextDecoder().decode((await reader.read()).value);
      const [event, ...rest] = buffer.split("\n\n");
      buffer = rest.join("\n\n");
      return JSON.parse(event.split("data: ")[1]);
    },
    close() {
      stop.abort();
      server.close();
    },
  };
}

describe("upload status", () => {
  it("queues one job per upload, saved with the file", async () => {
    const res = await upload("priya", rfq, "second.xlsx");
    expect(res.body.status).toBe("received");
    expect(await Job.countDocuments({ key: `extract:${res.body._id}`, status: "pending" })).toBe(1);
  });

  it("pushes a status change to the open screen, and only the company's own files", async () => {
    const acme = await open_stream("priya");
    const bolt = await open_stream("bolt");
    try {
      expect(acme.type).toContain("text/event-stream");
      expect((await acme.next()).find((f) => f._id === acme_file).status).toBe("received");
      expect((await bolt.next()).map((f) => f.company_id)).not.toContain(acme_id);

      await Job.updateOne({ key: `extract:${acme_file}` }, { status: "processing" });
      expect((await acme.next()).find((f) => f._id === acme_file).status).toBe("processing");
    } finally {
      acme.close();
      bolt.close();
    }
  });

  it("limits how many streams one user can hold, and frees them on close", async () => {
    const streams = [];
    for (let i = 0; i < 5; i++) streams.push(await open_stream("ravi"));
    const sixth = await open_stream("ravi");
    expect(sixth.status).toBe(429);
    sixth.close();
    streams.forEach((stream) => stream.close());
    await new Promise((done) => setTimeout(done, 200));
    const again = await open_stream("ravi");
    expect(again.status).toBe(200);
    again.close();
  });

  it("ends the stream when the user no longer exists", async () => {
    const stream = await open_stream("ravi");
    try {
      await stream.next();
      await User.deleteOne({ email: "ravi@acme.example.com" });
      expect(await stream.ended()).toBe(true);
    } finally {
      stream.close();
    }
  });
});
