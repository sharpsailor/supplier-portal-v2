import type { RequestHandler } from "express";
import { z } from "zod";
import { verify_chain } from "./audit";
import { object_id, parse } from "./input";
import { AuditLog, Comment, Company, Quote, Rfq, StoredFile, User } from "./models";

const query = z.object({
  entity: z.enum(["company", "rfq", "quote", "file", "comment"]).optional(),
  entity_id: object_id.optional(),
  // for the next page: entries older than this one
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/** Names for the ids in one page of entries, so the log reads without looking anything up. */
async function names_for(entries: { actor_id?: unknown; entity_id: unknown }[]) {
  const ids = entries.map((e) => e.entity_id);
  const comments = await Comment.find({ _id: { $in: ids } }, { rfq_id: 1 });
  const [users, companies, quotes, files] = await Promise.all([
    User.find({ _id: { $in: entries.map((e) => e.actor_id) } }),
    Company.find({ _id: { $in: ids } }),
    Quote.find({ _id: { $in: ids } }),
    StoredFile.find({ _id: { $in: ids } }),
  ]);
  const rfqs = await Rfq.find({ _id: { $in: [...ids, ...quotes.map((q) => q.rfq_id), ...comments.map((c) => c.rfq_id)] } });
  const quote_companies = await Company.find({ _id: { $in: quotes.map((q) => q.company_id) } });

  const labels = new Map<string, string>();
  for (const c of [...companies, ...quote_companies]) labels.set(String(c._id), c.name);
  for (const r of rfqs) labels.set(String(r._id), r.number);
  for (const q of quotes) labels.set(String(q._id), `${labels.get(String(q.rfq_id))} quote from ${labels.get(String(q.company_id))}`);
  for (const f of files) labels.set(String(f._id), f.original_name);
  for (const c of comments) labels.set(String(c._id), `${labels.get(String(c.rfq_id))} comment`);
  return { labels, actors: new Map(users.map((u) => [String(u._id), u.name])) };
}

export const list_audit: RequestHandler = async (req, res) => {
  const { entity, entity_id, before, limit } = parse(query, req.query);
  const filter = { ...(entity && { entity }), ...(entity_id && { entity_id }), ...(before && { seq: { $lt: before } }) };
  const entries = await AuditLog.find(filter).sort({ seq: -1 }).limit(limit).lean();
  const { labels, actors } = await names_for(entries);
  res.json(
    entries.map(({ seq, at, actor_id, action, entity, entity_id, from, to }) => ({
      seq,
      at,
      who: actor_id ? (actors.get(String(actor_id)) ?? String(actor_id)) : "system",
      action,
      entity,
      entity_id,
      what: labels.get(String(entity_id)) ?? String(entity_id),
      from,
      to,
    })),
  );
};

export const verify_audit: RequestHandler = async (_req, res) => {
  res.json(await verify_chain());
};
