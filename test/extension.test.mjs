import assert from "node:assert/strict";
import test from "node:test";
import { validateToolArguments } from "@earendil-works/pi-ai";
import { blockTypes, isDrawable, prepareBlock } from "../blocks.ts";
import extension from "../extension.ts";
import { CATALOG, validateAction, validateMessages } from "../protocol.ts";
import { action, inlineAdvancedMessages, messages } from "./example.mjs";

function setup() {
  const tools = new Map();
  const commands = new Map();
  const events = [];
  const userMessages = [];
  extension({
    registerTool(value) { tools.set(value.name, value); },
    registerCommand(name, value) { commands.set(name, value); },
    sendUserMessage(message) { userMessages.push(message); },
    events: { emit(name, value) { events.push({ name, value }); } },
  });
  let finish;
  const ctx = {
    mode: "tui",
    hasUI: true,
    isIdle: () => true,
    notifications: [],
    ui: { notify(message, type) { ctx.notifications.push({ message, type }); }, custom(factory) { return new Promise((resolve) => {
      finish = resolve;
      factory({}, {}, {}, resolve);
    }); } },
  };
  return {
    tool: tools.get("a2ui_show"),
    display: tools.get("a2ui_render"),
    demoTool: tools.get("a2ui_demo"),
    demo: commands.get("a2ui-demo"),
    commands,
    events,
    userMessages,
    ctx,
    answer(value) { finish(value); },
  };
}

test("demo command requests the inline demo and its tool claims a conversation card", async () => {
  const { demo, demoTool, commands, events, userMessages, ctx, answer } = setup();
  assert.equal(commands.has("a2ui-view"), false);
  await demo.handler("", ctx);
  assert.match(userMessages[0], /a2ui_demo/);
  assert.match(userMessages[0], /对话/);
  assert.ok(events.some((event) => event.name === "pi-web/v1/tool-card" && event.value.tool === "a2ui_demo"));

  const pending = demoTool.execute("demo-call", {}, undefined, undefined, ctx);
  assert.deepEqual(events.at(-1), {
    name: "pi-web/v1/claim-ui",
    value: { toolCallId: "demo-call" },
  });
  const submission = {
    version: "1.0", action: { name: "submit", surfaceId: "demo", sourceComponentId: "submit",
      timestamp: "2026-01-01T00:00:00.000Z",
      context: { name: "Demo", agree: false, choice: ["ts"], slider: 5, date: "2030-06-15" } },
  };
  answer(submission);
  const result = await pending;
  assert.equal(result.details.status, "submitted");
  const kinds = new Set(result.details.messages[0].createSurface.components.map((component) => component.component));
  assert.deepEqual([...kinds].sort(), [
    "AudioPlayer", "Block", "Button", "Card", "CheckBox", "ChoicePicker", "Column", "DateTimeInput",
    "Divider", "Icon", "Image", "List", "Modal", "Row", "Slider", "Tabs", "Text", "TextField", "Video",
  ].sort());
  // Every extended node type has a drawable example in the demo.
  const specs = result.details.messages[0].createSurface.components.filter((component) => component.component === "Block").map((component) => component.spec);
  assert.deepEqual([...new Set(specs.filter(isDrawable).map((spec) => spec.type))].sort(), Object.keys(blockTypes).sort());
  for (const spec of specs.filter(isDrawable)) {
    const notes = [];
    prepareBlock(spec, notes);
    assert.deepEqual(notes, [], spec.type);
  }
  assert.deepEqual(validateAction(validateMessages(result.details.messages), submission), submission);
});

test("claims a tool card and returns the verified action", async () => {
  const { tool, events, ctx, answer } = setup();
  const result = tool.execute("call-1", { messages, fallbackText: "Choose a language" }, undefined, undefined, ctx);
  assert.deepEqual(events[0], { name: "pi-web/v1/tool-card", value: { tool: "a2ui_render", entry: "./web/card.js" } });
  assert.deepEqual(events[1], { name: "pi-web/v1/tool-card", value: { tool: "a2ui_show", entry: "./web/card.js" } });
  assert.deepEqual(events[2], { name: "pi-web/v1/tool-card", value: { tool: "a2ui_demo", entry: "./web/card.js" } });
  assert.deepEqual(events[3], { name: "pi-web/v1/claim-ui", value: { toolCallId: "call-1" } });
  answer(action);
  assert.equal((await result).details.status, "submitted");
});

test("accepts a single createSurface message with initial state", async () => {
  const { tool, ctx, answer } = setup();
  assert.equal(tool.parameters.properties.messages.minItems, 1);
  const result = tool.execute("call-inline", { messages: inlineAdvancedMessages, fallbackText: "Choose" }, undefined, undefined, ctx);
  const submitted = structuredClone(action);
  Object.assign(submitted.action.context, { priority: 3, date: "" });
  answer(submitted);
  assert.equal((await result).details.status, "submitted");
});

test("provides a valid slider example in the tool parameter description", () => {
  const { tool } = setup();
  const description = tool.parameters.properties.messages.description;
  const example = description.slice(description.indexOf("Example slider messages: ") + "Example slider messages: ".length);
  const surface = validateMessages(JSON.parse(example));
  assert.deepEqual(validateAction(surface, {
    version: "1.0", action: { name: "submit", surfaceId: "example", sourceComponentId: "submit",
      timestamp: "2026-01-01T00:00:00.000Z", context: { number: 75 } },
  }).action.context, { number: 75 });
});

test("provides a valid display example in the tool parameter description", async () => {
  const { display } = setup();
  const description = display.parameters.properties.messages.description;
  const example = description.slice(description.indexOf("Example display messages: ") + "Example display messages: ".length);
  const result = await display.execute("example", { messages: JSON.parse(example), fallbackText: "Summary" });
  assert.equal(result.details.status, "rendered");
});

test("renders an informational surface without waiting for input", async () => {
  const { display, events } = setup();
  const informational = structuredClone(messages.slice(0, 2));
  informational[1].updateComponents.components = [
    { id: "root", component: "Card", child: "summary" },
    { id: "summary", component: "Text", text: "Project overview" },
  ];
  const result = await display.execute("call-1", { messages: informational, fallbackText: "Project overview" });
  assert.equal(result.details.status, "rendered");
  assert.deepEqual(result.details.messages, informational);
  assert.equal(result.content[0].text, "Project overview");
  assert.equal(events.length, 3);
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

test("a2ui_show gives up after timeoutMs and reports it", async () => {
  const { tool, ctx } = setup();
  assert.equal(tool.parameters.properties.timeoutMs.minimum, 1000);
  assert.equal(tool.parameters.properties.timeoutMs.maximum, 3600000);
  const result = await tool.execute("call-timeout", { messages, fallbackText: "Choose a language", timeoutMs: 1000 }, undefined, undefined, ctx);
  assert.equal(result.details.status, "timedOut");
  assert.match(result.content[0].text, /timed out/);
});

test("a2ui_render falls back to a text card when only fallbackText is given", async () => {
  const { display } = setup();
  const args = display.prepareArguments({ fallbackText: "Plain summary of the report." });
  validateToolArguments(display, { name: display.name, arguments: args });
  const result = await display.execute("fallback-only", args);
  assert.equal(result.details.status, "rendered");
  const texts = result.details.messages.flatMap((message) => (message.createSurface ?? message.updateComponents)?.components ?? []);
  assert.ok(texts.some((component) => component.component === "Text" && component.text === "Plain summary of the report."));
});

test("a2ui_show uses fallbackText as the question when no card content is given", async () => {
  const { tool, ctx, answer } = setup();
  const args = tool.prepareArguments({ fallbackText: "What should we call the project?" });
  validateToolArguments(tool, { name: tool.name, arguments: args });
  const pending = tool.execute("fallback-question", args, undefined, undefined, ctx);
  assert.ok(validateMessages(args.messages).inputs.size > 0);
  answer(undefined);
  const result = await pending;
  assert.equal(result.details.status, "cancelled");
});

test("a display card keeps the rest when a non-ASCII component fails validation", async () => {
  const { display } = setup();
  const card = [{ version: "1.0", createSurface: { surfaceId: "card", catalogId: CATALOG, components: [
    { id: "root", component: "Column", children: ["overview", "封面"] },
    { id: "overview", component: "Text", text: "Kept overview" },
    { id: "封面", component: "Image", url: "data:image/png;base64,AAAA" },
  ] } }];
  const result = await display.execute("cjk-id", { messages: card, fallbackText: "Reports" });
  assert.equal(result.details.status, "rendered");
  const components = result.details.messages.flatMap((message) => (message.createSurface ?? message.updateComponents)?.components ?? []);
  assert.ok(components.some((component) => component.text === "Kept overview"));
  assert.ok(components.some((component) => component.id === "封面" && component.variant === "caption"));
  assert.ok(result.details.notes.some((note) => /replaced a component/.test(note)));
});

test("display validation repairs only the failing definition of a repeated component ID", async () => {
  const { display } = setup();
  const good = { id: "封面", component: "Text", text: "Kept overview" };
  const bad = { id: "封面", component: "Image", url: "data:image/png;base64,AAAA" };
  for (const [initial, updated] of [[good, bad], [bad, good]]) {
    const args = display.prepareArguments({ messages: [
      { version: "1.0", createSurface: { surfaceId: "card", catalogId: CATALOG, components: [
        { id: "root", component: "Column", children: ["封面"] }, initial,
      ] } },
      { version: "1.0", updateComponents: { surfaceId: "card", components: [updated] } },
    ] });
    const result = await display.execute("repeated-id", args);
    const [create, update] = result.details.messages;
    const definitions = [create.createSurface.components[1], update.updateComponents.components[0]];
    assert.deepEqual(definitions[initial === good ? 0 : 1], good);
    assert.equal(definitions[initial === good ? 1 : 0].variant, "caption");
    assert.equal(result.details.notes.length, 1);
  }
});

test("display recovery for a bound image preserves message order and the original arguments", async () => {
  const { display } = setup();
  const card = [
    { version: "1.0", createSurface: { surfaceId: "card", catalogId: CATALOG, dataModel: { image: "invalid" }, components: [
      { id: "root", component: "Column", children: ["封面", "overview"] },
      { id: "封面", component: "Text", text: "Earlier definition" },
      { id: "overview", component: "Text", text: "Kept overview" },
    ] } },
    { version: "1.0", updateComponents: { surfaceId: "card", components: [
      { id: "封面", component: "Image", url: { "@path": "/image" } },
    ] } },
  ];
  const original = structuredClone(card);
  const result = await display.execute("bound-image", { messages: card, fallbackText: "Reports" });
  const [create, update] = result.details.messages;
  assert.deepEqual(create, original[0]);
  assert.equal(update.updateComponents.components[0].variant, "caption");
  assert.equal(result.details.notes.length, 1);
  assert.deepEqual(card, original);
});

test("display recovery preserves surface-level validation errors", async () => {
  const { display } = setup();
  await assert.rejects(
    display.execute("invalid-surface", { messages: [null], fallbackText: "Reports" }),
    { message: "messages[0] must be an object" },
  );
});

test("display recovery replaces up to four invalid components", async () => {
  const { display } = setup();
  const card = (count) => {
    const images = Array.from({ length: count }, (_, index) => ({
      id: `image${index}`, component: "Image", url: "data:image/png;base64,AAAA",
    }));
    return [{ version: "1.0", createSurface: { surfaceId: "card", catalogId: CATALOG, components: [
      { id: "root", component: "Column", children: images.map(({ id }) => id) }, ...images,
    ] } }];
  };
  const result = await display.execute("four-invalid", { messages: card(4), fallbackText: "Reports" });
  assert.equal(result.details.notes.length, 4);
  await assert.rejects(
    display.execute("five-invalid", { messages: card(5), fallbackText: "Reports" }),
    { message: "image4: image does not match its declared format" },
  );
});
