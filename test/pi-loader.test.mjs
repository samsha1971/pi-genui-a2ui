import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import test from "node:test";
import { createAgentSession, createEventBus, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import { fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai";

test("pi loads the local package and registers its tool and web card", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "pi-a2ui-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const eventBus = createEventBus();
  const events = [];
  eventBus.on("pi-web/v1/tool-card", (value) => events.push(value));
  const settingsManager = SettingsManager.inMemory({ packages: [resolve(".")] });
  const resourceLoader = new DefaultResourceLoader({
    cwd: dir, agentDir: dir, settingsManager, eventBus,
    noPromptTemplates: true, noThemes: true, noContextFiles: true,
  });
  await resourceLoader.reload();
  assert.deepEqual(resourceLoader.getExtensions().errors, []);
  const skills = resourceLoader.getSkills();
  assert.ok(skills.skills.some((skill) => skill.name === "a2ui-cards"));
  assert.deepEqual(skills.diagnostics.filter((item) => item.path?.includes("a2ui-cards")), []);
  const faux = fauxProvider({ models: [{ id: "a2ui-test" }] });
  const modelRuntime = await ModelRuntime.create({ authPath: join(dir, "auth.json"), modelsPath: null, refreshOnCreate: false });
  modelRuntime.registerNativeProvider(faux.provider);
  const { session } = await createAgentSession({
    cwd: dir, agentDir: dir, resourceLoader, settingsManager, modelRuntime,
    model: faux.getModel("a2ui-test"), sessionManager: SessionManager.inMemory(dir),
  });
  t.after(() => session.dispose());
  assert.ok(session.getAllTools().some((tool) => tool.name === "a2ui_show"));
  assert.ok(session.getAllTools().some((tool) => tool.name === "a2ui_render"));
  assert.ok(session.getAllTools().some((tool) => tool.name === "a2ui_demo"));
  assert.ok(session.getAllTools().some((tool) => tool.name === "a2ui_validate"));
  // Cards drawn from a codemode script are invisible, so card tools cannot be nested.
  for (const name of ["a2ui_render", "a2ui_show", "a2ui_demo"]) assert.equal(session.getToolDefinition(name).exposure, "model-only");
  const show = session.getToolDefinition("a2ui_show");
  assert.match(show.parameters.properties.messages.description, /Example slider messages:/);
  const display = session.getToolDefinition("a2ui_render");
  assert.match(display.parameters.properties.messages.description, /Example display messages:/);
  assert.match(display.description, /do not search installed packages/);
  assert.match(session.systemPrompt, /instead of searching installed files for A2UI syntax/);
  assert.match(session.systemPrompt, /<name>a2ui-cards<\/name>/);
  assert.deepEqual(events, [
    { tool: "a2ui_render", entry: "./web/card.js" },
    { tool: "a2ui_show", entry: "./web/card.js" },
    { tool: "a2ui_demo", entry: "./web/card.js" },
  ]);

  // Loose arguments must survive pi's own schema validation and reach the tool translated.
  faux.setResponses([
    fauxAssistantMessage([
      fauxToolCall("a2ui_render", { text: "| a | b |\n| --- | --- |\n| 1 | 2 |" }),
      fauxToolCall("a2ui_render", { messages: "{\"type\":\"column\",\"children\":[\"Hello there\"]}" }),
      fauxToolCall("a2ui_show", { text: "Pick one\n- A\n- B" }),
    ], { stopReason: "toolUse" }),
    fauxAssistantMessage("done"),
  ]);
  await session.prompt("show cards");
  const results = session.messages.filter((message) => message.role === "toolResult");
  assert.deepEqual(results.map((result) => [result.isError, result.details?.status]),
    [[false, "rendered"], [false, "rendered"], [false, "unavailable"]]);
  assert.match(JSON.stringify(results[0].details.messages), /\| 1 \| 2 \|/);
  assert.match(JSON.stringify(results[1].details.messages), /Hello there/);
  assert.match(JSON.stringify(results[2].details.messages), /"ChoicePicker"/);

  // Diagnostics reach the model, a bad component costs only itself and unrepairable input is an error.
  faux.setResponses([
    fauxAssistantMessage([
      fauxToolCall("a2ui_render", { messages: [{ type: "mermaid", code: "graph TD" }] }),
      fauxToolCall("a2ui_render", { messages: [{ type: "text", text: "kept" }, { type: "image", url: "data:image/png;base64,AAAA" }] }),
      fauxToolCall("a2ui_validate", { messages: "[{\"type\": text text}]" }),
      fauxToolCall("a2ui_validate", { messages: [{ type: "stat", label: "A" }] }),
      fauxToolCall("a2ui_render", { messages: "[{\"type\": text text}]" }),
    ], { stopReason: "toolUse" }),
    fauxAssistantMessage("done"),
  ]);
  const before = session.messages.length;
  await session.prompt("check cards");
  const [degraded, replaced, invalid, warned, failed] = session.messages.slice(before).filter((message) => message.role === "toolResult");
  assert.match(degraded.content[0].text, /diagnostics.*mermaid/);
  assert.match(replaced.content[0].text, /replaced a component/);
  assert.match(JSON.stringify(replaced.details.messages), /kept/);
  assert.match(invalid.content[0].text, /status=invalid[\s\S]*not valid JSON/);
  assert.match(warned.content[0].text, /valid_with_changes[\s\S]*missing value/);
  assert.equal(failed.isError, true);
});
