// Every screen, clicked through as the buyer, manager and supplier would.
import { expect, test, type Browser, type Page } from "@playwright/test";

const samples = "../docs-service/samples";
const emails = {
  buyer: "buyer@maker.example.com",
  manager: "manager@maker.example.com",
  supplier: "priya@acme.example.com",
  bolt: "sales@bolt.example.com",
};
const pages = {} as Record<keyof typeof emails, Page>;

async function sign_in(page: Page, email: string, type: "Buyer" | "Manager" | "Supplier") {
  await page.goto("/");
  await page.getByRole("radio", { name: type }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("demo1234");
  await page.getByRole("button", { name: /^sign in$/i }).click();
}

const open_rfq = async (page: Page, number: string) => {
  await page.goto("/#/rfqs");
  await page.getByRole("link", { name: number }).click();
  await expect(page.getByRole("heading", { name: number })).toBeVisible();
};
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const upload = (page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) =>
  page.locator('input[type="file"]').setInputFiles(typeof file === "string" ? `${samples}/${file}` : file);

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  for (const [who, email] of Object.entries(emails)) {
    const page = await (await browser.newContext()).newPage();
    await sign_in(page, email, who === "buyer" ? "Buyer" : who === "manager" ? "Manager" : "Supplier");
    await expect(button(page, "Sign out")).toBeVisible();
    pages[who as keyof typeof emails] = page;
  }
});

test("sign in refuses the wrong user type", async ({ page }) => {
  await sign_in(page, emails.buyer, "Supplier");
  await expect(page.getByText("Wrong email, password or user type")).toBeVisible();
  await expect(button(page, "Sign out")).toHaveCount(0);
});

test("sends an RFQ in 6 clicks", async () => {
  const { buyer, manager } = pages;
  let clicks = 0;
  const click = async (target: ReturnType<typeof button>) => {
    await target.click();
    clicks++;
  };
  await click(buyer.getByRole("link", { name: "New RFQ" }).first());
  await click(button(buyer, "Select all eligible"));
  await click(button(buyer, /create and submit/i));
  await expect(buyer.getByText("Awaiting approval").first()).toBeVisible();
  await manager.goto("/#/rfqs");
  await click(manager.getByRole("link", { name: "RFQ-0001" }));
  await click(button(manager, "Approve"));
  await expect(manager.getByText("Approved, not sent").first()).toBeVisible();
  await buyer.goto("/#/rfqs");
  await click(button(buyer, /^Send/));
  await expect(buyer.getByText("Open", { exact: true }).first()).toBeVisible();
  expect(clicks).toBe(6);
});

test("saves a draft, changes the list, submits and rejects", async () => {
  const { buyer, manager } = pages;
  await buyer.goto("/#/rfqs/new");
  await buyer.getByRole("checkbox", { name: /Acme Brakes/ }).check();
  await button(buyer, /draft/i).click();
  // a saved draft opens its own page
  await expect(buyer.getByRole("heading", { name: "RFQ-0002" })).toBeVisible();
  await button(buyer, "Change list").click();
  await buyer.getByRole("checkbox", { name: /Bolt Co/ }).check();
  await button(buyer, "Save list").click();
  await expect(buyer.getByRole("cell", { name: "Bolt Co" })).toBeVisible();
  await button(buyer, "Submit for approval").click();
  await open_rfq(manager, "RFQ-0002");
  await button(manager, "Reject").click();
  await expect(manager.getByText("Draft", { exact: true }).first()).toBeVisible();
});

test("supplier uploads, watches the status, downloads and revises a quote", async () => {
  const { supplier } = pages;
  await open_rfq(supplier, "RFQ-0001");
  await upload(supplier, "messy.xlsx");
  await expect(supplier.getByText("Processed")).toBeVisible();
  const [download] = await Promise.all([supplier.waitForEvent("download"), button(supplier, "Download").click()]);
  expect(download.suggestedFilename()).toBe("messy.xlsx");
  for (const [price, label, version] of [["105.5", "Submit quote", "v1"], ["101", "Submit new version", "v2"]]) {
    await supplier.getByLabel("Total unit price (USD)").fill(price);
    await supplier.getByLabel("Total unit price (USD)").press("Tab");
    await button(supplier, label).click();
    await expect(supplier.getByRole("cell", { name: version })).toBeVisible();
  }
});

test("buyer compares and corrects a flagged figure; the other supplier sees nothing of it", async () => {
  const { buyer, bolt } = pages;
  await open_rfq(buyer, "RFQ-0001");
  const grid = buyer.locator(".compare");
  await expect(grid.getByText("its parts add up to 100")).toBeVisible();
  await expect(grid.getByText("differs from the RFQ currency USD")).toBeVisible();
  await button(buyer, /^Correct Total unit price.*row 1: 130/).click();
  await buyer.getByLabel(/^Total unit price, Acme Brakes row 1/).fill("100");
  await button(buyer, "Save").click();
  await expect(grid.getByText("Corrected. Was 130")).toBeVisible();
  await expect(grid.getByText("its parts add up to 100")).toHaveCount(0);

  await open_rfq(bolt, "RFQ-0001");
  await expect(bolt.getByText("No files yet.")).toBeVisible();
  await expect(bolt.getByText("messy.xlsx")).toHaveCount(0);
  await expect(bolt.getByText("105.50")).toHaveCount(0);
});

test("manager sees a failed upload, retries, changes a supplier and verifies the audit log", async () => {
  const { supplier, manager } = pages;
  await open_rfq(supplier, "RFQ-0001");
  await upload(supplier, { name: "broken.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("PK not a workbook") });
  await expect(supplier.getByText("Failed", { exact: true })).toBeVisible();

  await manager.goto("/#/uploads");
  await expect(manager.getByRole("cell", { name: "broken.xlsx" })).toBeVisible();
  await button(manager, "Retry").click();
  await expect(manager.getByRole("cell", { name: "broken.xlsx" })).toBeVisible(); // still unreadable, so it returns

  await manager.goto("/#/suppliers");
  await manager.getByLabel("New status for Cedar Castings").selectOption("approved");
  await manager.getByRole("row", { name: /Cedar Castings/ }).getByRole("button", { name: "Save" }).click();
  await expect(manager.getByRole("row", { name: /Cedar Castings/ }).getByText("approved").first()).toBeVisible();

  await manager.goto("/#/audit");
  await expect(manager.getByRole("cell", { name: "supplier status changed" })).toBeVisible();
  await expect(manager.getByRole("cell", { name: "field corrected" })).toBeVisible();
  await button(manager, "Verify the log").click();
  await expect(manager.getByText(/none changed or removed/)).toBeVisible();
});

test("the menu folds, and signing out returns to sign in", async () => {
  const { bolt } = pages;
  await button(bolt, "Fold the menu").click();
  await expect(button(bolt, "Open the menu")).toBeVisible();
  await button(bolt, "Sign out").click();
  await expect(button(bolt, /^sign in$/i)).toBeVisible();
});
