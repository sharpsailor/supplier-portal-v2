import { createHash } from "node:crypto";
import type { ClientSession, Types } from "mongoose";
import { AuditLog } from "./models";

type Change = {
  actor_id: Types.ObjectId | null;
  action: string;
  entity: string;
  entity_id: Types.ObjectId;
  from: string;
  to: string;
};

type Entry = Change & { seq: number; at: Date; prev_hash: string };

// fields are listed one by one: the same order must be used to write and to verify
function hash_of({ seq, actor_id, action, entity, entity_id, from, to, at, prev_hash }: Entry) {
  const fields = { seq, actor_id, action, entity, entity_id, from, to, at, prev_hash };
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

/**
 * Adds one entry, chained to the one before by its hash. Must run inside the same
 * transaction as the change it records, so both are saved or neither is.
 */
export async function write_audit(session: ClientSession, change: Change) {
  const last = await AuditLog.findOne().sort({ seq: -1 }).session(session);
  // the database replaces broken characters, so do it first: the hash must cover what is stored
  const stored = (value: string) => Buffer.from(value).toString();
  const text = { from: stored(change.from), to: stored(change.to) };
  const entry = { seq: (last?.seq ?? 0) + 1, ...change, ...text, at: new Date(), prev_hash: last?.hash ?? "" };
  await AuditLog.create([{ ...entry, hash: hash_of(entry) }], { session });
}

/**
 * Walks the chain from the first entry. It finds an entry that was edited or one removed
 * from the middle. It cannot see entries cut from the end: compare the count and last hash.
 */
export async function verify_chain() {
  let seq = 0;
  let last_hash = "";
  for await (const entry of AuditLog.find().sort({ seq: 1 }).lean().cursor()) {
    const ok = entry.seq === seq + 1 && entry.prev_hash === last_hash && entry.hash === hash_of(entry as unknown as Entry);
    if (!ok) return { valid: false as const, broken_at: seq + 1 };
    seq = entry.seq;
    last_hash = entry.hash;
  }
  return { valid: true as const, entries: seq, last_hash };
}
