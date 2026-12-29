import type { ClientSession, QueryFilter } from "mongoose";
import { isValidObjectId } from "mongoose";
import { now } from "./clock";
import { HttpError } from "./http_error";
import { Company, Rfq } from "./models";

/** Who is asking. Always taken from the signed-in user, never from the request. */
type Viewer = { role: string; company_id?: unknown };

export const eligible = ["approved", "active"];

/** Add to any query for quotes, files or comments: a supplier gets only their company's. */
export function own_records(user: Viewer): QueryFilter<any> {
  return user.role === "supplier" ? { company_id: user.company_id } : {};
}

/** Which RFQs a user may see at all: a supplier only those sent to their company. */
export function visible_to(user: Viewer): QueryFilter<any> {
  if (user.role !== "supplier") return {};
  return { "invitations.company_id": user.company_id, status: { $in: ["open", "closed"] } };
}

/**
 * The only way to find one RFQ. If a supplier may not see it, it looks the same
 * as one that does not exist.
 */
export async function find_rfq(id: string, user: Viewer, session?: ClientSession) {
  const rfq = isValidObjectId(id) ? await Rfq.findOne({ _id: id, ...visible_to(user) }).session(session ?? null) : null;
  if (!rfq) throw new HttpError(404, "RFQ not found");
  return rfq;
}

/** For anything a supplier sends in: the RFQ is open, in time, and the company not blocked. */
export async function require_can_submit(
  rfq: Awaited<ReturnType<typeof find_rfq>>,
  user: Viewer,
  session?: ClientSession,
) {
  // checked on each request, not left to the background job
  if (rfq.status !== "open" || !rfq.deadline_at || now() > rfq.deadline_at) {
    throw new HttpError(409, "Submissions are closed for this RFQ");
  }
  return require_not_blocked(user, session);
}

/** A blocked company may read, but may not add anything, whatever state the RFQ is in. */
export async function require_not_blocked(user: Viewer, session?: ClientSession) {
  const company = await Company.findById(user.company_id).session(session ?? null);
  if (!company || !eligible.includes(company.status)) {
    throw new HttpError(403, "Your company is blocked and cannot submit");
  }
  return company;
}
