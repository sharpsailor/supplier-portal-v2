import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  // the tests follow one RFQ through its life, so they run in order
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  use: { baseURL: process.env.BASE_URL ?? "http://127.0.0.1:18080", viewport: { width: 1440, height: 900 }, screenshot: "only-on-failure" },
});
