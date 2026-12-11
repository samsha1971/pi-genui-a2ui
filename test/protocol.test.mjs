import assert from "node:assert/strict";
import test from "node:test";
import { validateAction, validateMessages } from "../protocol.ts";
import { action, messages } from "./example.mjs";

test("validates an official A2UI form and its action", () => {
  const surface = validateMessages(messages);
  assert.equal(surface.surfaceId, "main");
  assert.deepEqual(validateAction(surface, action), action);
  const literal = structuredClone(action);
  literal.action.context.name = "literal ${example}";
  assert.deepEqual(validateAction(surface, literal), literal);
});

test("rejects unsupported protocol features, malicious paths, and large inputs", () => {
  const media = structuredClone(messages);
  media[1].updateComponents.components[1] = { id: "title", component: "Image", url: "https://example.com/image" };
  assert.throws(() => validateMessages(media), /Unsupported component/);
  const fn = structuredClone(messages);
  fn[1].updateComponents.components[1].text = { "@call": "openUrl", args: {} };
  assert.throws(() => validateMessages(fn), /Unsupported JSON property/);
  const secret = structuredClone(messages);
  secret[1].updateComponents.components[2].variant = "obscured";
  assert.throws(() => validateMessages(secret), /obscured/);
  const path = structuredClone(messages);
  path[1].updateComponents.components[2].value = { "@path": "/__proto__/x" };
  assert.throws(() => validateMessages(path), /forbidden path/);
  const tooLarge = structuredClone(messages);
  tooLarge[1].updateComponents.components[1].text = "a".repeat(50000);
  assert.throws(() => validateMessages(tooLarge), /48 KiB/);
});

test("rejects forged actions, extra fields and invalid choice values", () => {
  const surface = validateMessages(messages);
  const forged = structuredClone(action);
  forged.action.sourceComponentId = "name";
  assert.throws(() => validateAction(surface, forged), /allowed button/);
  const choice = structuredClone(action);
  choice.action.context.language = ["invalid"];
  assert.throws(() => validateAction(surface, choice), /Invalid choice/);
  const extra = structuredClone(action);
  extra.action.context.extra = "forged";
  assert.throws(() => validateAction(surface, extra), /context keys/);
});
