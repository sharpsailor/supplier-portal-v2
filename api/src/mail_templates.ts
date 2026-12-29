// What each mail looks like. Mail programs need tables and inline styles, not stylesheets.

export type MailDetails = { number: string; part: string; currency: string; deadline?: Date | null };
export type MailKind = "approval_needed" | "rfq_sent" | "reminder";
export type Rendered = { subject: string; text: string; html: string };

const designs: Record<MailKind, { colour: string; label: string; subject: string; heading: string; message: string; next: string }> = {
  approval_needed: {
    colour: "#7c3aed",
    label: "Approval needed",
    subject: "bid list needs your approval",
    heading: "A bid list is waiting for you",
    message: "A buyer has submitted the bid list for this request for quotation.",
    next: "Sign in as manager and approve or reject it.",
  },
  rfq_sent: {
    colour: "#2563eb",
    label: "New invitation",
    subject: "request for quotation",
    heading: "You are invited to quote",
    message: "Your company has been invited to quote for the part below.",
    next: "Sign in, upload your cost breakdown workbook and submit your quote before the deadline.",
  },
  reminder: {
    colour: "#d97706",
    label: "Reminder",
    subject: "less than 24 hours left",
    heading: "Your quote is still missing",
    message: "We have no quote from your company yet, and submissions close in less than 24 hours.",
    next: "Sign in and submit your quote now. Late quotes cannot be accepted.",
  },
};

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const format_date = (date: Date) =>
  `${new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(date)} UTC`;

export function render(kind: MailKind, details: MailDetails, portal_url = process.env.PORTAL_URL): Rendered {
  const design = designs[kind];
  const rows: [string, string][] = [
    ["RFQ", details.number],
    ["Part", details.part],
    ["Currency", details.currency],
  ];
  if (details.deadline) rows.push(["Closes", format_date(details.deadline)]);

  const text = [design.heading, "", design.message, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", design.next].join("\n");

  const table = rows
    .map(
      ([name, value]) =>
        `<tr><td style="padding:10px 16px;color:#64748b;border-bottom:1px solid #e2e8f0;width:110px">${name}</td>` +
        `<td style="padding:10px 16px;font-weight:600;border-bottom:1px solid #e2e8f0">${escape(value)}</td></tr>`,
    )
    .join("");
  // a button only when there is somewhere for it to go
  const button = portal_url
    ? `<p style="margin:24px 0 0"><a href="${escape(portal_url)}" style="background:${design.colour};color:#ffffff;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:600">Open the portal</a></p>`
    : "";

  const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#0f172a;color:#ffffff;padding:18px 28px;font-size:16px;font-weight:700">Supplier Portal</td></tr>
<tr><td style="height:4px;background:${design.colour}"></td></tr>
<tr><td style="padding:28px">
<span style="display:inline-block;background:${design.colour};color:#ffffff;border-radius:999px;padding:4px 12px;font-size:12px;font-weight:700">${design.label}</span>
<h1 style="font-size:22px;margin:16px 0 8px">${design.heading}</h1>
<p style="margin:0 0 20px;line-height:1.5">${design.message}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;font-size:14px">${table}</table>
<p style="margin:20px 0 0;line-height:1.5"><strong>Next step:</strong> ${design.next}</p>${button}
</td></tr>
<tr><td style="padding:16px 28px;background:#f8fafc;color:#64748b;font-size:12px">Sent automatically by the Supplier Portal. Please do not reply.</td></tr>
</table></td></tr></table></body></html>`;

  return { subject: `${details.number}: ${design.subject}`, text, html };
}
