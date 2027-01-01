import type { ClientSession, Types } from "mongoose";
import nodemailer from "nodemailer";
import { eligible } from "./access";
import { render, type MailKind, type Rendered } from "./mail_templates";
import { Company, Job, Part, Quote, Rfq, StoredFile, User } from "./models";

// The mail service. Mail is queued as a job and sent later, so a mail server that is down never blocks or loses anything.

type Mail = { kind: MailKind; rfq_id: Types.ObjectId; company_id?: Types.ObjectId; file_id?: Types.ObjectId };
export type Send = (message: Rendered & { to: string[] }) => Promise<unknown>;

const max_attempts = 10;

/** The key stops the same mail being queued twice. Retries use real time, not the simulated clock. */
export async function queue_mail(key: string, mail: Mail, session?: ClientSession) {
  await Job.updateOne(
    { key },
    { $setOnInsert: { type: "mail", payload: mail, status: "pending", attempts: 0, run_at: new Date() } },
    { upsert: true, session },
  );
}

/** Who gets it, decided at send time. Null means it no longer needs sending. */
async function compose(mail: Mail) {
  const rfq = await Rfq.findById(mail.rfq_id);
  if (!rfq) return null;
  const part = await Part.findById(rfq.part_id);
  const details = { number: rfq.number, part: `${part?.part_number} ${part?.name}`, currency: rfq.currency, deadline: rfq.deadline_at };

  if (mail.kind === "approval_needed") {
    if (rfq.status !== "awaiting_approval") return null;
    const managers = await User.find({ role: "manager" });
    return { to: managers.map((u) => u.email), ...render(mail.kind, details) };
  }

  if (mail.kind === "upload_failed") {
    // not sent if someone has already retried it
    if (!(await Job.exists({ key: `extract:${mail.file_id}`, status: "failed" }))) return null;
    const file = await StoredFile.findById(mail.file_id);
    const supplier = file && (await Company.findById(file.company_id));
    if (!file || !supplier) return null;
    const managers = await User.find({ role: "manager" });
    return { to: managers.map((u) => u.email), ...render(mail.kind, { ...details, company: supplier.name, file: file.original_name }) };
  }

  // one mail per company: suppliers never see each other in an address line
  const company = await Company.findById(mail.company_id);
  if (rfq.status !== "open" || !company || !eligible.includes(company.status)) return null;
  if (mail.kind === "reminder" && (await Quote.exists({ rfq_id: rfq._id, company_id: company._id }))) return null;

  const to = (await User.find({ company_id: company._id })).map((u) => u.email);
  return { to, ...render(mail.kind, details) };
}

/** Sender and recipients. MAIL_REDIRECT_TO sends everything to one inbox, since the demo users do not exist. */
export function addressed(message: Rendered & { to: string[] }) {
  const from = process.env.MAIL_FROM || "portal@maker.example.com";
  const redirect = process.env.MAIL_REDIRECT_TO;
  if (!redirect) return { from, ...message };
  return { from, ...message, to: [redirect], subject: `${message.subject} (for ${message.to.join(", ")})` };
}

const transport = () => nodemailer.createTransport(process.env.SMTP_URL || "smtp://mailpit:1025");
const smtp_send: Send = (message) => transport().sendMail(addressed(message));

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
