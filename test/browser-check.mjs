import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { validateAction, validateMessages } from "../protocol.ts";
import { translateArguments } from "../translate.ts";
import { demoMessages } from "../demo.ts";
import { inlineAdvancedMessages, looseMessages, displayMessages, emptyContextMessages, templateMessages, nestedTemplateMessages, mediaDisplayMessages, mediaMessages, messages, modalMessages, modalDisplayMessages, dynamicIconMessages, logicalCheckMessages, buttonCheckMessages, dynamicMediaMessages, actionExpressionMessages, blockEdgeMessages } from "./example.mjs";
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
  const externalRequests = [];
  page.on("request", (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(url)) externalRequests.push(request.url());
  });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  const frame = page.frameLocator("#frame");
  const cancelButton = frame.getByRole("button", { name: "Cancel" });
  await cancelButton.waitFor();
  assert.equal(await cancelButton.textContent(), "×");
  const closePosition = await cancelButton.evaluate((element) => {
    const button = element.getBoundingClientRect();
    const card = element.nextElementSibling.getBoundingClientRect();
    return {
      top: button.top - card.top,
      right: card.right - button.right,
    };
  });
  assert.ok(closePosition.top >= 0 && closePosition.top <= 12);
  assert.ok(closePosition.right >= 0 && closePosition.right <= 12);
  await frame.getByLabel("Project name").fill("My App");
  await frame.getByText("TypeScript", { exact: true }).click();
  await frame.getByText("Include tests", { exact: true }).click();
  await frame.getByRole("button", { name: "Submit" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const result = JSON.parse(await page.locator("#result").textContent());
  const checked = validateAction(validateMessages(messages), result.value);
  assert.deepEqual(checked.action.context, { name: "My App", language: ["ts"], tests: true });
  await frame.getByRole("status").getByText("Submitted").waitFor();
  assert.equal(await cancelButton.count(), 0);
  assert.equal(await frame.getByRole("button", { name: "Submit" }).evaluate((element) => Boolean(element.closest("[inert]"))), true);
  await page.goto(`${url}#zh-CN`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByRole("button", { name: "取消", exact: true }).waitFor();
  await page.locator("#frame").evaluate((element) => {
    element.contentWindow.postMessage({ type: "locale", locale: "ko" }, "*");
  });
  await frame.getByRole("button", { name: "취소", exact: true }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"cancel"'));
  await page.goto(`${url}#blocks`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  const firstColumn = frame.getByRole("table").first().locator("tbody tr td:first-child");
  await frame.getByRole("button", { name: "Score" }).click();
  assert.deepEqual(await firstColumn.allTextContents(), ["Beta", "Alpha"]);
  await frame.getByRole("button", { name: /Score/ }).click();
  assert.deepEqual(await firstColumn.allTextContents(), ["Alpha", "Beta"]);
  for (const text of ["Feb", "Share: 1", "Second amount: 100", "22", "+12%", "done first", "+ after", "main.ts", "Launch"]) await frame.getByText(text).first().waitFor();
  await frame.getByRole("button", { name: "Two" }).click();
  await frame.getByRole("button", { name: "Two ✓" }).waitFor();
  await frame.getByText("More", { exact: true }).click();
  await frame.getByText("Hidden note").waitFor();
  await frame.getByText(/Start-->Stop/).waitFor();
  await frame.getByText("<img src=x onerror=alert(1)>", { exact: true }).waitFor();
  assert.ok(await frame.getByRole("img", { name: "Dot" }).evaluate(async (element) => { await element.decode(); return element.naturalWidth > 0; }));
  assert.equal(await frame.locator("img[src='x'], .gx script").count(), 0);
  assert.equal(await frame.getByRole("alert").count(), 0);
  if (process.env.PI_A2UI_SHOT) await page.locator("#frame").screenshot({ path: process.env.PI_A2UI_SHOT });
  validateMessages(translateArguments({ messages: blockEdgeMessages }, false).messages, { requireAction: false });
  await page.goto(`${url}#blocks-edge`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByText("v1.4").waitFor();
  await frame.getByText("Now shipping").waitFor();
  await frame.getByText("All regions").waitFor();
  await frame.getByText("Passed", { exact: true }).waitFor();
  const badgeIcon = frame.locator(".gx-badge").filter({ hasText: "Verified" }).locator("i.gx-icon");
  await frame.getByText("Verified").waitFor();
  const badgeIconMetrics = await badgeIcon.evaluate(async (element) => {
    await document.fonts.ready;
    return { family: getComputedStyle(element).fontFamily, width: element.getBoundingClientRect().width };
  });
  assert.equal(await badgeIcon.getAttribute("aria-hidden"), "true");
  assert.match(badgeIconMetrics.family, /A2UI Material Icons/);
  assert.ok(badgeIconMetrics.width < 20, `badge icon renders as text (${badgeIconMetrics.width}px)`);
  assert.equal(await frame.getByRole("progressbar").getAttribute("aria-valuenow"), "100");
  await frame.getByText("const answer = 42;").waitFor();
  await frame.getByText("Before", { exact: true }).waitFor();
  await frame.getByText("After", { exact: true }).waitFor();
  await frame.getByText("Slide one").waitFor();
  assert.equal(await frame.getByRole("img", { name: "Dot" }).count(), 1);
  await frame.getByText("Row A").waitFor();
  await frame.getByText("12ok").waitFor();
  await frame.getByText("plain", { exact: true }).waitFor();
  await frame.getByText("Totals", { exact: true }).waitFor();
  await frame.getByText("→ then").waitFor();
  await frame.getByText("Ada Lovelace").waitFor();
  await frame.getByText("Documentation").waitFor();
  await frame.getByText("https://example.com/docs").waitFor();
  await frame.getByText("npm i pi-genui-a2ui").waitFor();
  await frame.getByText("More", { exact: true }).click();
  await frame.getByText("Hidden detail").waitFor();
  await frame.getByText("Home / Docs / API").waitFor();
  await frame.getByRole("img", { name: "pi logo" }).waitFor();
  assert.equal(await frame.getByText("Stars").count(), 1);
  await frame.getByText("@ada").waitFor();
  await frame.getByText("Hello world").waitFor();
  await frame.getByText("[image] https://example.com/z.png").waitFor();
  await frame.getByText("Engineer").waitFor();
  await frame.getByText("Two", { exact: true }).waitFor();
  await frame.getByText("Second").waitFor();
  await frame.getByText("Data").waitFor();
  await frame.getByText("Launched").waitFor();
  assert.equal(await frame.locator('a[href], img[src^="http"]').count(), 0);
  assert.equal(await frame.getByRole("alert").count(), 0);
  await page.goto(`${url}#loose`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByRole("cell", { name: "pi", exact: true }).waitFor();
  await frame.getByText("Beta", { exact: true }).click();
  await frame.getByRole("button", { name: "Submit" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const loose = validateMessages(translateArguments({ messages: looseMessages }, true).messages);
  const looseAnswer = JSON.parse(await page.locator("#result").textContent()).value;
  assert.deepEqual(validateAction(loose, looseAnswer).action.context, { "Pick one": ["Beta"] });
  // The finished card stays up with the server's messages.
  await frame.getByRole("status").getByText("Submitted").waitFor();
  assert.equal(await frame.getByRole("radio", { name: "Beta" }).isChecked(), true);
  const fallbackQuestion = { fallbackText: "What should we call the project?" };
  await page.goto(`${url}#fallback-question`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByText("What should we call the project?").waitFor();
  await frame.getByLabel("回答").fill("Orbit");
  await frame.getByRole("button", { name: "Submit" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const fallbackAnswer = JSON.parse(await page.locator("#result").textContent()).value;
  assert.deepEqual(validateAction(validateMessages(translateArguments(fallbackQuestion, true).messages), fallbackAnswer).action.context, { answer: "Orbit" });
  await page.goto(`${url}#display`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByText("Project overview").waitFor();
  await frame.getByText("Hello Ada").waitFor();
  const outerCardSizing = await frame.locator("#card").evaluate((element) => {
    const style = getComputedStyle(element);
    return { maxHeight: style.maxHeight, overflow: style.overflow };
  });
  assert.deepEqual(outerCardSizing, { maxHeight: "none", overflow: "visible" });
  await frame.getByText("1,234.56", { exact: true }).waitFor();
  await frame.getByText("$1,234.56", { exact: true }).waitFor();
  await frame.getByText("Sunday March 9 2025 07:05:00", { exact: true }).waitFor();
  await frame.getByText("apples", { exact: true }).waitFor();
  await frame.getByText("Nested: 1,234.56", { exact: true }).waitFor();
  await frame.locator("strong").getByText("bold").waitFor();
  assert.equal(await frame.locator('a[href], img[src^="http"]').count(), 0);
  await frame.getByText(/a link and alt text/).waitFor();
  const image = frame.getByRole("img", { name: "Sample image" });
  await image.waitFor();
  assert.equal(await image.evaluate(async (element) => {
    await element.decode();
    return element.naturalWidth;
  }), 1);
  await frame.getByText("Details", { exact: true }).click();
  await frame.getByText("More details").waitFor();
  assert.equal(await frame.getByRole("button", { name: "Cancel" }).count(), 0);
  validateMessages(dynamicMediaMessages, { requireAction: false });
  await page.goto(`${url}#dynamic-media`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  const boundImage = frame.getByRole("img", { name: "Bound image" });
  assert.equal(await boundImage.evaluate(async (element) => { await element.decode(); return element.naturalWidth; }), 1);
  assert.equal(await frame.locator("audio").evaluate((element) => element.src.startsWith("data:audio/wav;base64,")), true);
  assert.equal(await frame.locator("video").evaluate((element) => element.poster.startsWith("data:image/png;base64,")), true);
  validateMessages(templateMessages, { requireAction: false });
  await page.goto(`${url}#template`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByText("Alpha", { exact: true }).waitFor();
  await frame.getByText("Beta", { exact: true }).waitFor();
  await frame.getByText("Count: 2", { exact: true }).waitFor();
  await frame.getByText("Count: 5", { exact: true }).waitFor();
  for (const index of ["0", "1", "10", "11"]) await frame.getByText(index, { exact: true }).waitFor();
  validateMessages(nestedTemplateMessages, { requireAction: false });
  await page.goto(`${url}#nested-template`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  for (const text of ["First group", "Second group", "Alpha", "Beta", "Gamma"]) {
    await frame.getByText(text, { exact: true }).waitFor();
  }
  assert.equal(await frame.getByText("0", { exact: true }).count(), 2);
  assert.equal(await frame.getByText("1", { exact: true }).count(), 1);
  validateMessages(dynamicIconMessages, { requireAction: false });
  await page.goto(`${url}#dynamic-icons`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.locator('a2ui-icon svg path[d="M0 0 L12 12"]').waitFor();
  await frame.locator('a2ui-icon svg path[d="M1 1 L10 10"]').waitFor();
  await frame.locator("a2ui-icon i").getByText("check").waitFor();
  await frame.getByText("Logical visibility").waitFor();
  assert.equal(await frame.locator('a2ui-basic-text[aria-hidden="true"]').count(), 1);
  validateMessages(logicalCheckMessages);
  await page.goto(`${url}#logical-checks`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByLabel("Project name").fill("ab");
  await frame.getByRole("button", { name: "Submit" }).click();
  await frame.getByRole("alert").filter({ hasText: "Invalid combination" }).waitFor();
  assert.equal((await page.locator("#result").textContent()).includes('"answer"'), false);
  await frame.getByLabel("Project name").fill("123");
  await frame.getByRole("button", { name: "Submit" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const logicalResult = JSON.parse(await page.locator("#result").textContent());
  const logicalAction = validateAction(validateMessages(logicalCheckMessages), logicalResult.value).action;
  assert.equal(logicalAction.context.name, "123");
  assert.equal(logicalAction.userMessage, "123");
  validateMessages(buttonCheckMessages);
  await page.goto(`${url}#button-checks`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  const checkedButton = frame.getByRole("button", { name: "Submit" });
  assert.equal(await checkedButton.isDisabled(), true);
  await frame.getByLabel("Project name").fill("Example");
  assert.equal(await checkedButton.isDisabled(), true);
  await frame.getByText("Include tests", { exact: true }).click();
  await checkedButton.click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const buttonResult = JSON.parse(await page.locator("#result").textContent());
  assert.equal(validateAction(validateMessages(buttonCheckMessages), buttonResult.value).action.context.tests, true);
  validateMessages(actionExpressionMessages);
  await page.goto(`${url}#action-expressions`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByLabel("Project name").fill("Ada");
  await frame.getByRole("button", { name: "Submit" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const expressionResult = JSON.parse(await page.locator("#result").textContent());
  const verifiedExpression = validateAction(validateMessages(actionExpressionMessages), expressionResult.value).action;
  assert.equal(verifiedExpression.context.summary, "Hello Ada");
  assert.equal(verifiedExpression.userMessage, "Hello Ada");
  await page.goto(`${url}#advanced`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByText("Existing project", { exact: true }).waitFor();
  const advancedSubmit = frame.getByRole("button", { name: "Create project" });
  assert.equal(await advancedSubmit.getAttribute("aria-description"), "Create the project");
  await advancedSubmit.click();
  await frame.getByRole("alert").filter({ hasText: "Enter a project name" }).waitFor();
  assert.equal((await page.locator("#result").textContent()).includes('"answer"'), false);
  await frame.getByLabel("Project name").fill("A");
  assert.equal(await frame.getByRole("alert").count(), 0);
  await advancedSubmit.click();
  await frame.getByRole("alert").filter({ hasText: "Use at least three characters" }).waitFor();
  assert.equal((await page.locator("#result").textContent()).includes('"answer"'), false);
  await frame.getByLabel("Project name").fill("My App");
  await frame.getByText("Hello My App").waitFor();
  await frame.getByLabel("Filter options").fill("python");
  await frame.getByText("Python", { exact: true }).waitFor();
  assert.equal(await frame.getByText("TypeScript", { exact: true }).count(), 0);
  await frame.getByLabel("Filter options").clear();
  await frame.getByText("TypeScript", { exact: true }).click();
  await frame.getByLabel("Priority").press("ArrowRight");
  assert.equal(await frame.getByLabel("Due date").getAttribute("min"), "2030-01-01");
  await frame.getByLabel("Due date").fill("2030-06-15");
  await advancedSubmit.click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const advancedResult = JSON.parse(await page.locator("#result").textContent());
  const checkedAdvanced = validateAction(validateMessages(inlineAdvancedMessages), advancedResult.value);
  assert.deepEqual(checkedAdvanced.action.context, {
    name: "My App", language: ["ts"], tests: false, priority: 4, date: "2030-06-15",
  });
  await page.goto(`${url}#advanced-update`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByRole("button", { name: "Create project" }).click();
  await frame.getByRole("alert").filter({ hasText: "Enter a project name" }).waitFor();
  assert.equal((await page.locator("#result").textContent()).includes('"answer"'), false);
  await page.goto(`${url}#media`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  validateMessages(mediaMessages);
  const audio = frame.locator("audio");
  const video = frame.locator("video");
  await audio.waitFor();
  await video.waitFor();
  await video.evaluate((element) => new Promise((resolve, reject) => {
    if (element.readyState >= 1) return resolve();
    element.addEventListener("loadedmetadata", resolve, { once: true });
    element.addEventListener("error", () => reject(new Error("Video failed to load")), { once: true });
  }));
  assert.equal(await video.evaluate((element) => element.videoWidth), 16);
  assert.equal(await video.evaluate((element) => element.poster.startsWith("data:image/png;base64,")), true);
  assert.equal(await audio.evaluate((element) => element.autoplay), false);
  assert.equal(await video.evaluate((element) => element.autoplay), false);
  await audio.evaluate(async (element) => { element.loop = true; await element.play(); });
  await video.evaluate(async (element) => { element.loop = true; await element.play(); });
  assert.equal(await audio.evaluate((element) => element.paused), false);
  assert.equal(await video.evaluate((element) => element.paused), false);
  await frame.getByRole("button", { name: "Submit" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const mediaResult = JSON.parse(await page.locator("#result").textContent());
  validateAction(validateMessages(mediaMessages), mediaResult.value);
  assert.equal(await audio.evaluate((element) => element.paused), true);
  assert.equal(await video.evaluate((element) => element.paused), true);

  validateMessages(mediaDisplayMessages, { requireAction: false });
  await page.goto(`${url}#media-display`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await audio.waitFor();
  assert.equal(await audio.evaluate((element) => Boolean(element.closest("[inert]"))), false);
  assert.equal(await frame.getByRole("button", { name: "Cancel" }).count(), 0);

  const demo = validateMessages(demoMessages);
  await page.goto(`${url}#demo`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByText("Row、Column、Icon 和 Text").waitFor();
  await frame.getByText("List：第一项").waitFor();
  await frame.getByRole("button", { name: "Modal：打开弹窗" }).click();
  await frame.getByRole("dialog", { name: "Modal 演示" }).waitFor();
  assert.equal((await page.locator("#result").textContent()).includes('"answer"'), false);
  await frame.getByRole("button", { name: "Close" }).click();
  assert.equal(await frame.getByRole("dialog").count(), 0);
  await frame.getByText("图片与媒体", { exact: true }).click();
  const demoImage = frame.getByRole("img", { name: "彩色示例图片" });
  assert.equal(await demoImage.evaluate(async (element) => { await element.decode(); return element.naturalWidth; }), 120);
  const demoAudio = frame.locator("audio");
  const demoVideo = frame.locator("video");
  await demoAudio.evaluate(async (element) => { element.loop = true; await element.play(); });
  await demoVideo.evaluate(async (element) => { element.loop = true; await element.play(); });
  assert.equal(await demoAudio.evaluate((element) => element.paused), false);
  assert.equal(await demoVideo.evaluate((element) => element.videoWidth), 16);
  await frame.getByText("输入与提交", { exact: true }).click();
  await frame.getByLabel("TextField：名称").clear();
  await frame.getByRole("button", { name: "Button：提交并关闭" }).click();
  await frame.getByRole("alert").filter({ hasText: "请输入名称" }).waitFor();
  await frame.getByText("数据与图表", { exact: true }).click();
  for (const text of ["服务可用性", "table：点表头排序", "chart：环形图", "keyvalue"]) await frame.getByText(text, { exact: true }).waitFor();
  await frame.getByText("扩展组件", { exact: true }).click();
  for (const text of ["这是一条提示。", "badge：已通过", "index.ts", "entity-card", "mermaid"]) await frame.getByText(text).first().waitFor();
  assert.equal(await frame.getByRole("alert").filter({ hasText: /FAILED|Error/ }).count(), 0);
  await frame.getByText("输入与提交", { exact: true }).click();
  await frame.getByLabel("TextField：名称").fill("组件测试");
  await frame.getByText("CheckBox：启用选项", { exact: true }).click();
  await frame.getByText("Python", { exact: true }).click();
  await frame.getByLabel("Slider：级别").press("ArrowRight");
  await frame.getByLabel("DateTimeInput：日期").fill("2031-07-12");
  await frame.getByRole("button", { name: "Button：提交并关闭" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const demoResult = JSON.parse(await page.locator("#result").textContent());
  const demoAction = validateAction(demo, demoResult.value);
  assert.deepEqual(demoAction.action.context, {
    name: "组件测试", agree: true, choice: ["py"], slider: 6, date: "2031-07-12",
  });

  // The server may replace part of a card that could not be drawn from its raw arguments.
  await page.goto(`${url}#replaced`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByText("Server caption").waitFor();
  assert.equal(await frame.locator("textarea").count(), 0);

  await page.goto(`${url}#demo-tool`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByText("Row、Column、Icon 和 Text").waitFor();
  await frame.getByText("布局与文本", { exact: true }).waitFor();
  const demoCancel = frame.getByRole("button", { name: "Cancel", exact: true });
  await frame.getByText("输入与提交", { exact: true }).click();
  await demoCancel.waitFor();
  await frame.getByText("布局与文本", { exact: true }).click();
  assert.equal(await demoCancel.getAttribute("aria-haspopup"), null);
  await demoCancel.click();
  assert.equal(await frame.getByRole("dialog").count(), 0);
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"cancel"'));

  // Pi Web's theme takes precedence over the browser's system preference.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`${url}#demo-light`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  const icon = frame.locator("a2ui-icon i");
  await icon.waitFor();
  const iconFont = await icon.evaluate(async (element) => {
    await document.fonts.ready;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    context.font = `24px ${getComputedStyle(element).fontFamily}`;
    return {
      loaded: document.fonts.check('24px "A2UI Material Icons"'),
      width: element.getBoundingClientRect().width,
      ligatures: ["check", "favorite"].map((name) => context.measureText(name).width),
    };
  });
  assert.equal(iconFont.loaded, true);
  assert.equal(iconFont.width, 24);
  assert.deepEqual(iconFont.ligatures, [24, 24]);
  const demoText = frame.getByText("Row、Column、Icon 和 Text");
  assert.equal(await demoText.evaluate((element) => getComputedStyle(element).color), "rgb(26, 26, 26)");
  assert.equal(await frame.locator("a2ui-card .a2ui-card").evaluate((element) => getComputedStyle(element).backgroundColor), "rgb(245, 245, 245)");

  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => {
    document.querySelector("#frame").contentWindow.postMessage({
      type: "theme",
      colorScheme: "dark",
      theme: { "--bg": "#1a1a1a", "--bg-panel": "#242424", "--border": "#454545", "--text": "#e8e8e8", "--text-muted": "#b7b7b7", "--accent": "#a4c2f4", "--accent-contrast": "#182234" },
    }, "*");
  });
  await frame.locator('.a2ui-shell[data-color-scheme="dark"]').waitFor();
  const shellSizing = await frame.locator(".a2ui-shell").evaluate((element) => {
    const panel = element.querySelector(":scope > div");
    return [element, panel].map((node) => {
      const style = getComputedStyle(node);
      return { height: style.height, maxHeight: style.maxHeight, overflow: style.overflow };
    });
  });
  assert.deepEqual(shellSizing.map(({ maxHeight, overflow }) => ({ maxHeight, overflow })), [
    { maxHeight: "none", overflow: "visible" },
    { maxHeight: "none", overflow: "visible" },
  ]);
  assert.equal(await demoText.evaluate((element) => getComputedStyle(element).color), "rgb(232, 232, 232)");
  assert.equal(await frame.locator("a2ui-card .a2ui-card").evaluate((element) => getComputedStyle(element).backgroundColor), "rgb(36, 36, 36)");
  await frame.getByText("输入与提交", { exact: true }).click();
  assert.equal(await frame.getByLabel("TextField：名称").evaluate((element) => getComputedStyle(element).borderColor), "rgb(69, 69, 69)");
  assert.equal(await frame.getByRole("button", { name: "Button：提交并关闭" }).evaluate((element) => getComputedStyle(element).color), "rgb(24, 34, 52)");
  const selectedChoice = frame.locator("a2ui-choicepicker label").filter({ hasText: "TypeScript" });
  const unselectedChoice = frame.locator("a2ui-choicepicker label").filter({ hasText: "Python" });
  assert.equal(await selectedChoice.evaluate((element) => getComputedStyle(element).borderColor), "rgb(164, 194, 244)");
  assert.equal(await unselectedChoice.evaluate((element) => getComputedStyle(element).borderColor), "rgb(69, 69, 69)");
  await unselectedChoice.click();
  await frame.locator("a2ui-choicepicker label:has(input:checked)").filter({ hasText: "Python" }).waitFor();
  await unselectedChoice.evaluate(async (element) => { await Promise.all(element.getAnimations().map((animation) => animation.finished)); });
  assert.equal(await unselectedChoice.evaluate((element) => getComputedStyle(element).borderColor), "rgb(164, 194, 244)");
  await page.locator("#frame").evaluate((element) => { element.style.width = "280px"; });
  assert.equal(await frame.locator(".a2ui-shell").evaluate((element) => element.scrollWidth <= element.clientWidth), true);

  await page.goto(`${url}#modal`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  const openDialog = frame.getByRole("button", { name: "Open dialog" });
  await openDialog.focus();
  await openDialog.press("Enter");
  const dialog = frame.getByRole("dialog", { name: "Example dialog" });
  await dialog.waitFor();
  await page.waitForFunction(() => parseInt(document.querySelector("#frame").style.height, 10) >= 420);
  assert.equal(await openDialog.getAttribute("aria-expanded"), "true");
  assert.equal((await page.locator("#result").textContent()).includes('"answer"'), false);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await openDialog.getAttribute("aria-expanded"), "false");
  assert.equal(await openDialog.evaluate((element) => document.activeElement === element), true);
  await openDialog.click();
  await dialog.waitFor();
  await frame.getByLabel("Dialog name").clear();
  await frame.getByRole("button", { name: "Confirm" }).click();
  await dialog.getByRole("alert").getByText("Dialog name is required").waitFor();
  assert.equal((await page.locator("#result").textContent()).includes('"answer"'), false);
  await frame.getByRole("button", { name: "Close" }).click();
  await dialog.waitFor({ state: "hidden" });
  await openDialog.click();
  await dialog.waitFor();
  await frame.getByLabel("Dialog name").fill("Ada");
  assert.equal(await dialog.getByRole("alert").count(), 0);
  await frame.getByRole("button", { name: "Confirm" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  await dialog.waitFor({ state: "hidden" });
  const modalResult = JSON.parse(await page.locator("#result").textContent());
  assert.deepEqual(validateAction(validateMessages(modalMessages), modalResult.value).action.context, { name: "Ada" });

  validateMessages(modalDisplayMessages, { requireAction: false });
  await page.goto(`${url}#modal-display`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByRole("button", { name: "Open information" }).click();
  await frame.getByRole("dialog", { name: "Information dialog" }).getByText("Information content").waitFor();
  assert.equal((await page.locator("#result").textContent()).includes('"answer"'), false);
  await frame.locator(".a2ui-modal-overlay").click({ position: { x: 2, y: 2 } });
  assert.equal(await frame.getByRole("dialog").count(), 0);

  await page.goto(`${url}#empty-context`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await frame.getByRole("button", { name: "Confirm" }).click();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"answer"'));
  const emptyContextResult = JSON.parse(await page.locator("#result").textContent());
  assert.deepEqual(validateAction(validateMessages(emptyContextMessages), emptyContextResult.value).action.context, {});

  await page.goto(`${url}#modal-text`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  const textTrigger = frame.getByRole("button", { name: "Open with keyboard" });
  await textTrigger.focus();
  await textTrigger.press("Space");
  await frame.getByRole("dialog", { name: "Information dialog" }).waitFor();
  await page.keyboard.press("Escape");
  await frame.getByRole("dialog").waitFor({ state: "hidden" });

  await page.goto(`${url}#modal-long`);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#result")?.textContent?.includes('"ready"'));
  await page.locator("#frame").evaluate((element) => { element.style.width = "240px"; });
  await frame.getByRole("button", { name: "Open information" }).click();
  const longDialog = frame.getByRole("dialog", { name: "Information dialog" });
  await longDialog.waitFor();
  await page.waitForFunction(() => parseInt(document.querySelector("#frame").style.height, 10) >= 420);
  const geometry = await frame.locator(".a2ui-modal-content").evaluate((element) => ({
    width: element.getBoundingClientRect().width,
    viewport: document.documentElement.clientWidth,
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }));
  assert.ok(geometry.width <= geometry.viewport);
  assert.ok(geometry.scrollHeight > geometry.clientHeight);

  assert.deepEqual(externalRequests, []);
  console.log("Sandbox renderer: modal, demo, themes, offline icon font, form checks, templates, markdown, media, all block types, cancellation and tabs passed.");
} finally {
  if (browser) await browser.close();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
