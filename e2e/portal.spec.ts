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
  // a large file on a slow link shows how much has gone up
  const link = await supplier.context().newCDPSession(supplier);
  const speed = (bytes: number) => link.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: bytes });
  await speed(750_000);
  const buffer = Buffer.alloc(3_000_000);
  buffer.write("PK not a workbook");
  await upload(supplier, { name: "broken.xlsx", mimeType: "application/octet-stream", buffer });
  await expect(supplier.getByText(/Uploading: [1-9]\d?%/)).toBeVisible();
  await speed(-1);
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

test("3D: a pin stays on its spot, and only its supplier and the maker see the comment", async () => {
  test.setTimeout(420_000); // without a graphics card the 3D is drawn in software, slowly
  const { buyer, manager, supplier, bolt } = pages;
  await open_rfq(supplier, "RFQ-0001");
  await expect(supplier.getByTestId("model-stats")).toContainText("108,936 triangles");
  await expect(supplier.getByTestId("model-stats")).toContainText("loaded in");

  const canvas = supplier.locator(".viewer canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await supplier.getByRole("textbox", { name: "Comment" }).fill("Wall looks thin here");
  await button(supplier, "Add comment").click();
  await expect(supplier.getByRole("button", { name: /^Wall looks thin here/ })).toBeVisible();

  const pin = button(supplier, "Pin 1");
  const where = async () => {
    const at = (await pin.boundingBox())!;
    const view = (await canvas.boundingBox())!;
    return { x: at.x - view.x, y: at.y - view.y };
  };
  await button(supplier, "Fit to view").click();
  await supplier.waitForTimeout(500);
  const before = await where();

  // turn the model: the pin moves with the surface, and comes back when the view does
  const view = (await canvas.boundingBox())!;
  await supplier.mouse.move(view.x + 100, view.y + 100);
  await supplier.mouse.down();
  await supplier.mouse.move(view.x + 400, view.y + 160, { steps: 10 });
  await supplier.mouse.up();
  await supplier.waitForTimeout(500);
  const turned = await where();
  expect(Math.hypot(turned.x - before.x, turned.y - before.y)).toBeGreaterThan(20);
  await button(supplier, "Fit to view").click();
  await supplier.waitForTimeout(500);
  const back = await where();
  expect(Math.hypot(back.x - before.x, back.y - before.y)).toBeLessThan(3);

  // choosing the comment turns the camera to its pin, which ends up in the middle
  await supplier.getByRole("button", { name: /^Wall looks thin here/ }).click();
  await expect
    .poll(async () => {
      const at = await where();
      const size = (await canvas.boundingBox())!;
      return Math.hypot(at.x + 12 - size.width / 2, at.y + 12 - size.height / 2);
    })
    .toBeLessThan(15);

  // the dot itself opens the comment on the model, and starts no new one
  await pin.click();
  await expect(supplier.getByRole("note")).toHaveCount(0); // it was open from the list
  await pin.click();
  await expect(supplier.getByRole("note")).toContainText("Wall looks thin here");
  await expect(supplier.getByRole("textbox", { name: "Comment" })).toHaveCount(0);
  await pin.click();

  // from any other view, the dot turns the model to its spot
  const off_centre = async () => {
    const at = await where();
    const size = (await canvas.boundingBox())!;
    return Math.hypot(at.x + 12 - size.width / 2, at.y + 12 - size.height / 2);
  };
  await button(supplier, "Fit to view").click();
  await supplier.waitForTimeout(500);
  await pin.click();
  await expect.poll(off_centre).toBeLessThan(15);
  await expect(supplier.getByRole("note")).toContainText("Wall looks thin here");
  await pin.click();

  // the model still turns about its own centre: a drag carries the pin away from the middle
  await supplier.waitForTimeout(1500);
  const frame = (await canvas.boundingBox())!;
  await supplier.mouse.move(frame.x + 100, frame.y + 100);
  await supplier.mouse.down();
  await supplier.mouse.move(frame.x + 400, frame.y + 160, { steps: 10 });
  await supplier.mouse.up();
  await expect.poll(off_centre).toBeGreaterThan(3); // about the pin itself it would stay at 0

  // an open comment closes on a click anywhere in the view, and that click starts no new one
  for (const x of [15, -60]) {
    await pin.click();
    await expect(supplier.getByRole("note")).toBeVisible();
    await supplier.waitForTimeout(1500);
    const size = (await canvas.boundingBox())!;
    // first the empty corner, then just beside the dot, on the part
    await canvas.click({ position: x > 0 ? { x, y: x } : { x: size.width / 2 + x, y: size.height / 2 } });
    await expect(supplier.getByRole("note")).toHaveCount(0);
    await expect(supplier.getByRole("textbox", { name: "Comment" })).toHaveCount(0);
  }

  await supplier.getByLabel("Section").selectOption("x");
  await supplier.getByLabel("Where to cut").fill("40");
  await supplier.screenshot({ path: "test-results/section.png" });
  await supplier.getByLabel("Section").selectOption("off");
  await button(supplier, "Measure frame rate").click();
  await expect(supplier.getByTestId("model-stats")).toContainText("frames a second");
  console.log("viewer:", await supplier.getByTestId("model-stats").textContent());

  // the buyer reads the thread and answers in it; the manager can only read
  await open_rfq(buyer, "RFQ-0001");
  await buyer.getByLabel("Thread with").selectOption({ label: "Acme Brakes" });
  await expect(buyer.getByRole("button", { name: /^Wall looks thin here/ })).toBeVisible();
  // a comment that was already there when the page opened has its dot too
  await expect(button(buyer, "Pin 1")).toBeVisible();
  await buyer.getByLabel("Thread with").selectOption({ label: "Bolt Co" });
  await expect(buyer.getByText("No comments yet.")).toBeVisible();
  await open_rfq(manager, "RFQ-0001");
  await expect(manager.getByRole("button", { name: /^Wall looks thin here/ })).toBeVisible();
  await expect(manager.getByText("Click a point on the model")).toHaveCount(0);

  await open_rfq(bolt, "RFQ-0001");
  await expect(bolt.getByText("No comments yet.")).toBeVisible();
  await expect(bolt.getByText("Wall looks thin here")).toHaveCount(0);

  // only the writer is offered Delete
  await expect(buyer.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
  await open_rfq(supplier, "RFQ-0001");
  await button(supplier, "Edit comment: Wall looks thin here").click();
  await supplier.getByRole("textbox", { name: "Edit comment" }).fill("Wall is 2 mm here");
  await button(supplier, "Save").click();
  await expect(supplier.getByRole("button", { name: /^Wall is 2 mm here.*edited/ })).toBeVisible();

  // the same from the dot on the model
  await button(supplier, "Pin 1").click();
  await expect(supplier.getByRole("note")).toContainText("Wall is 2 mm here");
  for (const name of ["Edit", "Delete"]) {
    const icon = supplier.getByRole("note").getByRole("button", { name });
    await icon.hover();
    expect(await icon.evaluate((el) => getComputedStyle(el, "::after").content)).toBe(`"${name}"`);
  }
  await supplier.getByRole("note").getByRole("button", { name: "Edit" }).click();
  await expect(supplier.getByRole("textbox", { name: "Edit comment" })).toHaveValue("Wall is 2 mm here");
  await button(supplier, "Cancel").click();

  supplier.once("dialog", (dialog) => dialog.accept());
  await button(supplier, "Delete comment: Wall is 2 mm here").click();
  await expect(supplier.getByText("No comments yet.")).toBeVisible();
});

test("each part has its own model", async () => {
  const { buyer } = pages;
  await buyer.goto("/#/rfqs/new");
  await buyer.getByRole("combobox", { name: "Part" }).click();
  await buyer.getByRole("option", { name: "PART-002 Brake disc assembly" }).click();
  await button(buyer, /draft/i).click();
  await expect(buyer.getByRole("heading", { name: "RFQ-0003" })).toBeVisible();
  await expect(buyer.getByText("PART-002 Brake disc assembly")).toBeVisible();
  await expect(buyer.getByTestId("model-stats")).toContainText("loaded in");
  await expect(buyer.getByTestId("model-stats")).not.toContainText("108,936");
});

test("without 3D graphics the rest of the page still works", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith("webgl") ? null : (original as any).call(this, type, ...rest);
    } as typeof original;
  });
  await sign_in(page, emails.buyer, "Buyer");
  await open_rfq(page, "RFQ-0001");
  await expect(page.getByText("This computer cannot show 3D")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Comparison" })).toBeVisible();
});

// last but one: moving the clock closes every RFQ above
test("moving the clock sends the reminder, then closes the RFQ", async ({ request }) => {
  const { supplier, manager } = pages;
  await manager.goto("/#/rfqs");
  const token = await manager.evaluate(() => sessionStorage.getItem("portal_token"));
  const advance = (hours: number) => request.post("/api/clock/advance", { headers: { Authorization: `Bearer ${token}` }, data: { hours } });
  const mails = async () => (await (await request.get("http://127.0.0.1:18025/api/v1/messages?limit=200")).json()).messages.map((m: { Subject: string }) => m.Subject);

  expect((await advance(20 * 24 + 12)).ok()).toBe(true); // 12 hours before the deadline
  await expect.poll(async () => (await mails()).filter((s: string) => /less than 24 hours left/i.test(s)).length, { timeout: 40_000 }).toBeGreaterThan(0);
  expect((await advance(24)).ok()).toBe(true);

  await open_rfq(supplier, "RFQ-0001");
  await expect(supplier.getByText("Closed", { exact: true }).first()).toBeVisible();
  await expect(supplier.locator('input[type="file"]')).toHaveCount(0);
  await expect(button(supplier, /submit/i)).toHaveCount(0);
});

test("the menu folds, and signing out returns to sign in", async () => {
  const { bolt } = pages;
  await button(bolt, "Fold the menu").click();
  await expect(button(bolt, "Open the menu")).toBeVisible();
  await button(bolt, "Sign out").click();
  await expect(button(bolt, /^sign in$/i)).toBeVisible();
});
