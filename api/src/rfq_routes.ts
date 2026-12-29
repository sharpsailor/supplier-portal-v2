import type { RequestHandler } from "express";
import mongoose, { type ClientSession, Types } from "mongoose";
import { z } from "zod";
import { eligible, find_rfq, own_records, require_can_submit, visible_to } from "./access";
import { write_audit } from "./audit";
import { now } from "./clock";
import { queue_mail } from "./mail_service";
import { HttpError } from "./http_error";
import { object_id, parse } from "./input";
import { Company, Part, Quote, Rfq, rfq_states } from "./models";

type RfqState = (typeof rfq_states)[number];

const response_days = 21;

// each button: which state it needs and which it leads to. Who may press it is set on the route.
const actions = {
  submit: { from: "draft", to: "awaiting_approval" },
  approve: { from: "awaiting_approval", to: "approved" },
  reject: { from: "awaiting_approval", to: "draft" },
  send: { from: "approved", to: "open" },
} satisfies Record<string, { from: RfqState; to: RfqState }>;

const bid_list = z.array(object_id).transform((ids) => [...new Set(ids)]);
const create_body = z.object({ part_id: object_id, currency: z.string().regex(/^[A-Z]{3}$/), company_ids: bid_list });
const bid_list_body = z.object({ company_ids: bid_list });
const quote_body = z.object({ total_unit_price: z.number().positive() });

/** The bid list rule: only approved or active companies. */
async function require_eligible(company_ids: (string | Types.ObjectId)[], session: ClientSession) {
  const companies = await Company.find({ _id: { $in: company_ids } }).session(session);
  if (companies.length !== company_ids.length) throw new HttpError(400, "Unknown supplier in the bid list");
  const refused = companies.filter((company) => !eligible.includes(company.status));
  if (refused.length) {
    const names = refused.map((company) => `${company.name} is ${company.status}`).join(", ");
    throw new HttpError(409, `Only approved or active suppliers can be on a bid list: ${names}`);
  }
}

/** What one user may see of an RFQ. A supplier never sees the bid list. */
async function view(rfq: Awaited<ReturnType<typeof find_rfq>>, role: string) {
  const part = await Part.findById(rfq.part_id, { part_number: 1, name: 1 });
  const { _id, number, currency, status, deadline_at } = rfq;
  const base = { _id, number, part, currency, status, deadline_at };
  if (role === "supplier") return base;

  const companies = await Company.find({ _id: { $in: rfq.invitations.map((i) => i.company_id) } });
  return { ...base, invitations: companies.map((c) => ({ company_id: c._id, name: c.name, status: c.status })) };
}

const audit_rfq = (session: ClientSession, actor_id: Types.ObjectId, id: Types.ObjectId, action: string, from: string, to: string) =>
  write_audit(session, { actor_id, action, entity: "rfq", entity_id: id, from, to });

export const list_rfqs: RequestHandler = async (_req, res) => {
  const user = res.locals.user;
  const { role } = user;
  const rfqs = await Rfq.find(visible_to(user)).sort({ number: -1 });
  res.json(await Promise.all(rfqs.map((rfq) => view(rfq, role))));
};

export const get_rfq: RequestHandler = async (req, res) => {
  const user = res.locals.user;
  res.json(await view(await find_rfq(String(req.params.id), user), user.role));
};

export const create_rfq: RequestHandler = async (req, res) => {
  const { part_id, currency, company_ids } = parse(create_body, req.body);
  const user = res.locals.user;
  const id = new Types.ObjectId();
  await mongoose.connection.transaction(async (session) => {
    if (!(await Part.exists({ _id: part_id }).session(session))) throw new HttpError(400, "Unknown part");
    await require_eligible(company_ids, session);
    const last = await Rfq.findOne().sort({ number: -1 }).session(session);
    const number = `RFQ-${String(Number(last?.number.slice(4) ?? 0) + 1).padStart(4, "0")}`;
    const invitations = company_ids.map((company_id) => ({ company_id }));
    await Rfq.create([{ _id: id, number, part_id, currency, status: "draft", created_by: user._id, invitations }], {
      session,
    });
    await audit_rfq(session, user._id, id, "rfq_created", "none", "draft");
  });
  res.status(201).json(await view(await find_rfq(id.toString(), user), user.role));
};

// changing an approved bid list sends the RFQ back to draft, so it is approved again
export const set_bid_list: RequestHandler = async (req, res) => {
  const { company_ids } = parse(bid_list_body, req.body);
  const user = res.locals.user;
  const id = String(req.params.id);
  await mongoose.connection.transaction(async (session) => {
    const rfq = await find_rfq(id, user, session);
    const from = rfq.status;
    if (from !== "draft" && from !== "approved") {
      throw new HttpError(409, `The bid list cannot change while the RFQ is ${from}`);
    }
    await require_eligible(company_ids, session);
    rfq.set({ invitations: company_ids.map((company_id) => ({ company_id })), status: "draft" });
    await rfq.save({ session });
    await audit_rfq(session, user._id, rfq._id, "bid_list_changed", from, "draft");
  });
  res.json(await view(await find_rfq(id, user), user.role));
};

export const rfq_action =
  (action: keyof typeof actions): RequestHandler =>
  async (req, res) => {
    const { from, to } = actions[action];
    const user = res.locals.user;
    const id = String(req.params.id);
    await mongoose.connection.transaction(async (session) => {
      const rfq = await find_rfq(id, user, session);
      if (rfq.status !== from) {
        throw new HttpError(409, `Cannot ${action}: the RFQ is ${rfq.status}, not ${from}`);
      }
      if (action !== "reject") {
        if (!rfq.invitations.length) throw new HttpError(409, "The bid list is empty");
        // a supplier may have been blocked since the list was built
        await require_eligible(rfq.invitations.map((i) => i.company_id), session);
      }
      rfq.status = to;
      if (action === "send") rfq.deadline_at = new Date(now().getTime() + response_days * 24 * 3600 * 1000);
      await rfq.save({ session });
      await audit_rfq(session, user._id, rfq._id, `rfq_${action}`, from, to);
      // queued with the change, so a mail exists exactly when the change does
      if (action === "submit") {
        await queue_mail(`approval:${rfq._id}:${Date.now()}`, { kind: "approval_needed", rfq_id: rfq._id }, session);
      }
      if (action === "send") {
        for (const { company_id } of rfq.invitations) {
          await queue_mail(`invite:${rfq._id}:${company_id}`, { kind: "rfq_sent", rfq_id: rfq._id, company_id }, session);
        }
      }
    });
    res.json(await view(await find_rfq(id, user), user.role));
  };

export const submit_quote: RequestHandler = async (req, res) => {
  const { total_unit_price } = parse(quote_body, req.body);
  const user = res.locals.user;
  let version = 0;
  await mongoose.connection.transaction(async (session) => {
    const rfq = await find_rfq(String(req.params.id), user, session);
    const company = await require_can_submit(rfq, user, session);
    const last = await Quote.findOne({ rfq_id: rfq._id, company_id: company._id }).sort({ version: -1 }).session(session);
    version = (last?.version ?? 0) + 1;
    const [quote] = await Quote.create(
      [{ rfq_id: rfq._id, company_id: company._id, version, lines: [{ part_id: rfq.part_id, total_unit_price }], submitted_by: user._id, submitted_at: now() }],
      { session },
    );
    await write_audit(session, {
      actor_id: user._id,
      action: "quote_submitted",
      entity: "quote",
      entity_id: quote._id,
      from: last ? `v${last.version}` : "none",
      to: `v${version}`,
    });
  });
  res.status(201).json({ version, total_unit_price });
};

export const list_quotes: RequestHandler = async (req, res) => {
  const user = res.locals.user;
  const rfq = await find_rfq(String(req.params.id), user);
  res.json(await Quote.find({ rfq_id: rfq._id, ...own_records(user) }).sort({ company_id: 1, version: 1 }));
};
