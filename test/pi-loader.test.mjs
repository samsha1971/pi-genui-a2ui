import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import test from "node:test";
import { createAgentSession, createEventBus, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import { fauxProvider } from "@earendil-works/pi-ai";

test("pi loads the local package and registers its tool and web card", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "pi-a2ui-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const eventBus = createEventBus();
  const events = [];
  eventBus.on("pi-web/v1/tool-card", (value) => events.push(value));
  const settingsManager = SettingsManager.inMemory({ packages: [resolve(".")] });
  const resourceLoader = new DefaultResourceLoader({
    cwd: dir, agentDir: dir, settingsManager, eventBus,
    noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
  });
  await resourceLoader.reload();
  assert.deepEqual(resourceLoader.getExtensions().errors, []);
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
  const show = session.getToolDefinition("a2ui_show");
  assert.match(show.parameters.properties.messages.description, /Example slider messages:/);
  const display = session.getToolDefinition("a2ui_render");
  assert.match(display.parameters.properties.messages.description, /Example display messages:/);
  assert.match(display.description, /do not search installed packages/);
  assert.match(session.systemPrompt, /instead of searching installed files for A2UI syntax/);
  assert.deepEqual(events, [
    { tool: "a2ui_render", entry: "./web/card.js" },
    { tool: "a2ui_show", entry: "./web/card.js" },
    { tool: "a2ui_demo", entry: "./web/card.js" },
  ]);
});
