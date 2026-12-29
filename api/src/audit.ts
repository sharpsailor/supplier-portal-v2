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

/**
 * Adds one entry, chained to the one before by its hash. Must run inside the same
 * transaction as the change it records, so both are saved or neither is.
 */
export async function write_audit(session: ClientSession, change: Change) {
  const last = await AuditLog.findOne().sort({ seq: -1 }).session(session);
  const entry = { seq: (last?.seq ?? 0) + 1, ...change, at: new Date(), prev_hash: last?.hash ?? "" };
  const hash = createHash("sha256").update(JSON.stringify(entry)).digest("hex");
  await AuditLog.create([{ ...entry, hash }], { session });
}
