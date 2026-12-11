import assert from "node:assert/strict";
import test from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { Fallback } from "../fallback.ts";

test("wraps fallback text to terminal width without splitting wide characters", () => {
  const message = "项目名称和开发语言🙂。".repeat(4);
  const fallback = new Fallback(`${message}\n请在聊天中回复。`, () => {});
  const lines = fallback.render(24);
  const narrowLines = fallback.render(8);
  const rendered = lines.join("").replace(/\s/g, "");

  assert.ok(lines.every((line) => visibleWidth(line) <= 22));
  assert.ok(narrowLines.every((line) => visibleWidth(line) <= 6));
  assert.ok(rendered.includes("A2UIcardisunavailable"));
  assert.ok(rendered.includes("项目名称"));
  assert.ok(rendered.includes("🙂"));
  assert.ok(rendered.includes("请在聊天中回复。"));
});
