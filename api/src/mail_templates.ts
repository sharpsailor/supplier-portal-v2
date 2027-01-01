// One HTML file per mail in api/email_templates, with {{placeholders}}. Subjects and plain text are here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Handlebars from "handlebars";

export type MailDetails = { number: string; part: string; currency: string; deadline?: Date | null; company?: string; file?: string };
export type Rendered = { subject: string; text: string; html: string };

const templates = {
  approval_needed: { subject: "bid list needs your approval", summary: "A bid list is waiting for your approval or rejection." },
  rfq_sent: { subject: "request for quotation", summary: "You are invited to quote. Sign in and submit before the deadline." },
  reminder: { subject: "less than 24 hours left", summary: "We have no quote from your company yet. Submit it now." },
  upload_failed: { subject: "an upload could not be processed", summary: "An uploaded workbook failed three times. The file is safe. Retry it under Failed uploads." },
};
export type MailKind = keyof typeof templates;

// compiled once at start, so a missing file stops the API rather than a mail
const compiled = Object.fromEntries(
  Object.keys(templates).map((kind) => [
    kind,
    Handlebars.compile(readFileSync(join(__dirname, "..", "email_templates", `${kind}.html`), "utf8")),
  ]),
);

const format_date = (date: Date) =>
  `${new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(date)} UTC`;

export function render(kind: MailKind, details: MailDetails, portal_url = process.env.PORTAL_URL): Rendered {
  const { subject, summary } = templates[kind];
  const values = { ...details, deadline: details.deadline ? format_date(details.deadline) : null, portal_url };
  const text = [
    summary,
    "",
    `RFQ: ${values.number}`,
    `Part: ${values.part}`,
    ...(values.company ? [`Supplier: ${values.company}`, `File: ${values.file}`] : []),
    `Currency: ${values.currency}`,
    ...(values.deadline ? [`Closes: ${values.deadline}`] : []),
  ].join("\n");
  // Handlebars escapes every {{value}}
  return { subject: `${values.number}: ${subject}`, text, html: compiled[kind](values) };
}
