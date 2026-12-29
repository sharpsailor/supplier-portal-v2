import { describe, expect, it } from "vitest";
import { addressed } from "../src/mail_service";
import { render } from "../src/mail_templates";

const details = { number: "RFQ-0001", part: "PART-001 <Gear> & co", currency: "USD", deadline: new Date("2027-01-19T18:50:00Z") };

describe("mail templates", () => {
  it("has a subject, a readable date and both a text and an HTML version", () => {
    const mail = render("rfq_sent", details);
    expect(mail.subject).toBe("RFQ-0001: request for quotation");
    expect(mail.text).toContain("Closes: 19 January 2027 at 18:50 UTC");
    expect(mail.html).toContain("You are invited to quote");
  });
  it("escapes values placed in the HTML", () => {
    const { html } = render("reminder", details);
    expect(html).not.toContain("<Gear>");
    expect(html).toContain("&lt;Gear&gt; &amp; co");
  });
  it("shows a button only when there is a portal address", () => {
    expect(render("rfq_sent", details, undefined).html).not.toContain("Open the portal");
    expect(render("rfq_sent", details, "http://portal.example").html).toContain('href="http://portal.example"');
  });
});

describe("mail addresses", () => {
  const message = { ...render("rfq_sent", details), to: ["priya@acme.example.com"] };
  it("keeps the real recipients unless a redirect is set", () => {
    delete process.env.MAIL_REDIRECT_TO;
    expect(addressed(message).to).toEqual(["priya@acme.example.com"]);
  });
  it("sends everything to the redirect address and says who it was for", () => {
    process.env.MAIL_REDIRECT_TO = "me@example.org";
    expect(addressed(message)).toMatchObject({ to: ["me@example.org"], subject: expect.stringContaining("priya@acme.example.com") });
    delete process.env.MAIL_REDIRECT_TO;
  });
});
