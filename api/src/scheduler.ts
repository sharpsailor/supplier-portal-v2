import mongoose, { type Types } from "mongoose";
import { write_audit } from "./audit";
import { load_clock, now } from "./clock";
import { queue_mail, send_due_mail } from "./mail_service";
import { Job, Quote, Rfq } from "./models";

/** Queues reminders in the last 24 hours and closes RFQs past their deadline. Safe to run any number of times. */
export async function run_deadlines() {
  const time = now();
  const soon = new Date(time.getTime() + 24 * 3_600_000);

  for (const rfq of await Rfq.find({ status: "open", deadline_at: { $gt: time, $lte: soon } })) {
    const quoted = new Set((await Quote.distinct("company_id", { rfq_id: rfq._id })).map(String));
    for (const { company_id } of rfq.invitations) {
      if (quoted.has(String(company_id))) continue;
      await queue_mail(`reminder:${rfq._id}:${company_id}`, { kind: "reminder", rfq_id: rfq._id, company_id });
    }
  }

  for (const { _id } of await Rfq.find({ status: "open", deadline_at: { $lte: time } }, { _id: 1 })) {
    const id = _id as Types.ObjectId;
    await mongoose.connection.transaction(async (session) => {
      const rfq = await Rfq.findOne({ _id, status: "open" }).session(session);
      if (!rfq) return;
      rfq.status = "closed";
      await rfq.save({ session });
      // no user did this: the system did
      await write_audit(session, { actor_id: null, action: "rfq_closed", entity: "rfq", entity_id: id, from: "open", to: "closed" });
    });
  }
}

/** The background loop. The next round is planned only when this one has finished. */
export function start_scheduler(every_ms = 10_000) {
  const round = async () => {
    try {
      await load_clock();
      await run_deadlines();
      await send_due_mail();
    } catch (error) {
      console.error("scheduler:", error);
    }
    setTimeout(round, every_ms);
  };
  // a mail left half sent by a restart is tried again
  Job.updateMany({ type: "mail", status: "processing" }, { status: "pending" }).then(round, round);
}
