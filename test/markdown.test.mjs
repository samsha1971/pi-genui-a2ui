import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { renderSafeMarkdown } from "../web/markdown.ts";

test("renders simple Markdown without active HTML, links, or images", async () => {
  const dom = new JSDOM("");
  const previousWindow = globalThis.window;
  const previousParser = globalThis.DOMParser;
  globalThis.window = dom.window;
  globalThis.DOMParser = dom.window.DOMParser;
  try {
    const html = await renderSafeMarkdown("**Bold** [label](https://example.com) ![picture](https://example.com/a.png) <script>alert(1)</script>");
    const document = new dom.window.DOMParser().parseFromString(html, "text/html");
    assert.equal(document.querySelector("strong")?.textContent, "Bold");
    assert.equal(document.querySelector("a, img, script"), null);
    assert.match(document.body.textContent, /label picture <script>alert\(1\)<\/script>/);
  } finally {
    globalThis.window = previousWindow;
    globalThis.DOMParser = previousParser;
    dom.window.close();
  }
});
