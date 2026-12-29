import type { ClientSession, Types } from "mongoose";
import nodemailer from "nodemailer";
import { eligible } from "./access";
import { Company, Job, Quote, Rfq, User } from "./models";

// Mail is queued as a job and sent later, so a mail server that is down never blocks or loses anything.

type Mail = { kind: "approval_needed" | "rfq_sent" | "reminder"; rfq_id: Types.ObjectId; company_id?: Types.ObjectId };
export type Send = (message: { to: string[]; subject: string; text: string }) => Promise<unknown>;

const max_attempts = 10;

/** The key stops the same mail being queued twice. Retries use real time, not the simulated clock. */
export async function queue_mail(key: string, mail: Mail, session?: ClientSession) {
  await Job.updateOne(
    { key },
    { $setOnInsert: { type: "mail", payload: mail, status: "pending", attempts: 0, run_at: new Date() } },
    { upsert: true, session },
  );
}

/** Who gets it and what it says, decided at send time. Null means it no longer needs sending. */
async function compose(mail: Mail) {
  const rfq = await Rfq.findById(mail.rfq_id);
  if (!rfq) return null;

  if (mail.kind === "approval_needed") {
    if (rfq.status !== "awaiting_approval") return null;
    const managers = await User.find({ role: "manager" });
    return { to: managers.map((u) => u.email), subject: `${rfq.number}: bid list needs your approval`, text: `Please approve or reject the bid list of ${rfq.number}.` };
  }

  // one mail per company: suppliers never see each other in an address line
  const company = await Company.findById(mail.company_id);
  if (rfq.status !== "open" || !company || !eligible.includes(company.status)) return null;
  if (mail.kind === "reminder" && (await Quote.exists({ rfq_id: rfq._id, company_id: company._id }))) return null;

  const to = (await User.find({ company_id: company._id })).map((u) => u.email);
  const deadline = rfq.deadline_at!.toISOString();
  return mail.kind === "reminder"
    ? { to, subject: `${rfq.number}: less than 24 hours left`, text: `We have no quote from you yet. Submissions close at ${deadline}.` }
    : { to, subject: `${rfq.number}: request for quotation`, text: `You are invited to quote. Submissions close at ${deadline}.` };
}

const from = "portal@maker.example.com";
const transport = () => nodemailer.createTransport(process.env.SMTP_URL ?? "smtp://mailpit:1025");
const smtp_send: Send = (message) => transport().sendMail({ from, ...message });

/** Sends every mail that is due. A failure is retried later, a little further off each time. */
export async function send_due_mail(send: Send = smtp_send) {
  for (;;) {
    // claimed in one step, so a mail is never picked up twice
    const job = await Job.findOneAndUpdate(
      { type: "mail", status: "pending", run_at: { $lte: new Date() } },
      { status: "processing", $inc: { attempts: 1 } },
      { returnDocument: "after" },
    );
    if (!job) return;
    try {
      const message = await compose(job.payload as Mail);
      if (message) await send(message);
      job.status = "done";
    } catch (error) {
      console.error(`mail ${job.key} failed (attempt ${job.attempts}):`, (error as Error).message);
      job.status = job.attempts >= max_attempts ? "failed" : "pending";
      job.run_at = new Date(Date.now() + job.attempts * 30_000);
    }
    await job.save();
  }
}
