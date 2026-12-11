import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { validateAction, validateMessages } from "../protocol.ts";
import { messages } from "./example.mjs";
import { createFixtureServer } from "./browser-server.mjs";

const browserPath = process.env.PI_A2UI_BROWSER || [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find(existsSync);
if (!browserPath) throw new Error("Set PI_A2UI_BROWSER to a Chromium browser executable");
const server = createFixtureServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const url = `http://127.0.0.1:${server.address().port}/`;
let browser;
try {
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
  const page = await browser.newPage();
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  const frame = page.frameLocator("#frame");
  await frame.getByLabel("Project name").fill("My App");
  await frame.getByText("TypeScript", { exact: true }).click();
  await frame.getByText("Include tests", { exact: true }).click();
  await frame.getByRole("button", { name: "Submit" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const result = JSON.parse(await page.locator("#result").textContent());
  const checked = validateAction(validateMessages(messages), result.value);
  assert.deepEqual(checked.action.context, { name: "My App", language: ["ts"], tests: true });
  await frame.getByRole("status").getByText("Submitted").waitFor();
  assert.equal(await frame.getByRole("button", { name: "Submit" }).evaluate((element) => Boolean(element.closest("[inert]"))), true);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByRole("button", { name: "Cancel" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"cancel"'));
  console.log("Sandbox renderer: form, action validation and cancel passed.");
} finally {
  if (browser) await browser.close();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
