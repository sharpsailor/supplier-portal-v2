import { describe, expect, it } from "vitest";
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
    expect(html).toContain("&#60;Gear&#62; &#38; co");
  });
  it("shows a button only when there is a portal address", () => {
    expect(render("rfq_sent", details, undefined).html).not.toContain("Open the portal");
    expect(render("rfq_sent", details, "http://portal.example").html).toContain('href="http://portal.example"');
  });
});
