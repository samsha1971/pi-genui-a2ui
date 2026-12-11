import assert from "node:assert/strict";
import test from "node:test";
import extension from "../extension.ts";
import { action, messages } from "./example.mjs";

function setup() {
  let tool;
  const events = [];
  extension({
    registerTool(value) { tool = value; },
    registerCommand() {},
    events: { emit(name, value) { events.push({ name, value }); } },
  });
  let finish;
  const ctx = {
    mode: "tui",
    hasUI: true,
    ui: { custom(factory) { return new Promise((resolve) => {
      finish = resolve;
      factory({}, {}, {}, resolve);
    }); } },
  };
  return { tool, events, ctx, answer(value) { finish(value); } };
}

test("claims a tool card and returns the verified action", async () => {
  const { tool, events, ctx, answer } = setup();
  const result = tool.execute("call-1", { messages, fallbackText: "Choose a language" }, undefined, undefined, ctx);
  assert.deepEqual(events[0], { name: "pi-web/v1/tool-card", value: { tool: "a2ui_show", entry: "./web/card.js" } });
  assert.deepEqual(events[1], { name: "pi-web/v1/claim-ui", value: { toolCallId: "call-1" } });
  answer(action);
  assert.equal((await result).details.status, "submitted");
});

test("cancellation and abort are explicit, and forged answers fail", async () => {
  const first = setup();
  const cancelled = first.tool.execute("call-1", { messages, fallbackText: "Choose" }, undefined, undefined, first.ctx);
  first.answer(undefined);
  assert.equal((await cancelled).details.status, "cancelled");
  const second = setup();
  const controller = new AbortController();
  const stopped = second.tool.execute("call-2", { messages, fallbackText: "Choose" }, controller.signal, undefined, second.ctx);
  controller.abort();
  assert.equal((await stopped).details.status, "interrupted");
  const third = setup();
  const forged = third.tool.execute("call-3", { messages, fallbackText: "Choose" }, undefined, undefined, third.ctx);
  third.answer({ ...action, action: { ...action.action, name: "forged" } });
  await assert.rejects(forged, /allowed button/);
});
