import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { DataContext } from "@a2ui/web_core/resolution";
import { DataModel } from "@a2ui/web_core/state";
import { validateRegexCalls } from "../checks.ts";
import { safeCatalog } from "../expressions.ts";
import { validateAction, validateMessages } from "../protocol.ts";
import { action, audioData, displayMessages, emptyContextMessages, inlineAdvancedMessages, mediaMessages, messages, modalMessages, modalDisplayMessages, videoData } from "./example.mjs";

test("validates an official A2UI form and its action", () => {
  const surface = validateMessages(messages);
  assert.equal(surface.surfaceId, "main");
  assert.deepEqual(validateAction(surface, action), action);
  const literal = structuredClone(action);
  literal.action.context.name = "literal ${example}";
  assert.deepEqual(validateAction(surface, literal), literal);
});

test("supports createSurface with inline components and data model", () => {
  const surface = validateMessages(inlineAdvancedMessages);
  const submitted = structuredClone(action);
  submitted.action.context.priority = 3;
  submitted.action.context.date = "";
  assert.deepEqual(validateAction(surface, submitted), submitted);
  const invalidFilter = structuredClone(inlineAdvancedMessages);
  invalidFilter[0].createSurface.components.find((component) => component.id === "language").filterable = "yes";
  assert.throws(() => validateMessages(invalidFilter), /Invalid A2UI/);
  const invalidAccessibility = structuredClone(inlineAdvancedMessages);
  invalidAccessibility[0].createSurface.components.find((component) => component.id === "submit")["@accessibility"].hidden = "yes";
  assert.throws(() => validateMessages(invalidAccessibility), /Invalid A2UI/);

  const inlineDisplay = [{
    version: "1.0",
    createSurface: {
      surfaceId: "display", catalogId: messages[0].createSurface.catalogId,
      components: [{ id: "root", component: "Text", text: { "@path": "/name" } }],
      dataModel: { name: "Welcome" },
    },
  }];
  assert.doesNotThrow(() => validateMessages(inlineDisplay, { requireAction: false }));
  const modelOnly = structuredClone(inlineDisplay);
  const components = modelOnly[0].createSurface.components;
  delete modelOnly[0].createSurface.components;
  modelOnly.push({ version: "1.0", updateComponents: { surfaceId: "display", components } });
  assert.doesNotThrow(() => validateMessages(modelOnly, { requireAction: false }));

  const invalid = structuredClone(inlineDisplay);
  invalid[0].createSurface.components[0] = { id: "root", component: "Image", url: "https://example.com/image" };
  assert.throws(() => validateMessages(invalid, { requireAction: false }), /image data URI/);
  invalid[0].createSurface.components[0] = { id: "root", component: "TextField", label: "Name", value: { "@path": "/name" } };
  assert.throws(() => validateMessages(invalid, { requireAction: false }), /display-only/);
  invalid[0].createSurface.components = [{ id: "root", component: "Text", text: "OK" }];
  invalid[0].createSurface.dataModel = [];
  assert.throws(() => validateMessages(invalid, { requireAction: false }), /dataModel must be an object/);
  assert.throws(() => validateMessages([]), /1 to 8/);
});

test("allows @id/@type inside data-model values but keeps reserved directive and proto protections", () => {
  const withReservedDataKeys = structuredClone(messages);
  withReservedDataKeys[0].createSurface.dataModel = { "@id": "surface-root", "@type": "SurfaceModel" };
  withReservedDataKeys[2].updateDataModel.value = {
    value: "Example",
    language: ["ts"],
    tests: true,
    "@id": "item-1",
    "@type": "Project",
    details: { "@id": "details-1", "@type": "Details" },
    history: [{ "@id": "change-1", "@type": "Change" }],
  };
  const surface = validateMessages(withReservedDataKeys);
  assert.deepEqual(validateAction(surface, action), action);

  const invalidDirective = structuredClone(messages);
  invalidDirective[1].updateComponents.components.find((component) => component.id === "name").value = { "@id": "/name" };
  assert.throws(() => validateMessages(invalidDirective), (error) => {
    assert.equal(error?.message, "Unsupported JSON property: @id");
    return true;
  });

  const protoPoison = structuredClone(messages);
  const poisonedModel = { value: "Example", language: ["ts"], tests: true };
  Object.defineProperty(poisonedModel, "__proto__", { value: { polluted: true }, enumerable: true });
  protoPoison[2].updateDataModel.value = poisonedModel;
  assert.throws(() => validateMessages(protoPoison), (error) => {
    assert.equal(error?.message, "Unsupported JSON property: __proto__");
    return true;
  });
});

test("keeps the previous data-model nesting limit while allowing @ keys", () => {
  const nested = (levels) => {
    let value = { "@id": "leaf", "@type": "Leaf" };
    for (let i = 0; i < levels; i++) value = { next: value };
    return value;
  };
  const withinLimit = structuredClone(messages);
  withinLimit[2].updateDataModel.value = { value: "Example", language: ["ts"], tests: true, entity: nested(19) };
  assert.doesNotThrow(() => validateMessages(withinLimit));

  const beyondLimit = structuredClone(messages);
  beyondLimit[2].updateDataModel.value = { value: "Example", language: ["ts"], tests: true, entity: nested(20) };
  assert.throws(() => validateMessages(beyondLimit), (error) => {
    assert.equal(error?.message, "JSON nesting exceeds 24 levels");
    return true;
  });
});

test("the documented tool example passes A2UI validation", async () => {
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const inlineExample = readme.match(/### 单消息展示示例[\s\S]*?```json\s+([\s\S]*?)\s+```/);
  assert.ok(inlineExample, "README inline example not found");
  validateMessages(JSON.parse(inlineExample[1]).messages, { requireAction: false });
  const example = readme.match(/### 示例工具参数\s+```json\s+([\s\S]*?)\s+```/);
  assert.ok(example, "README tool example not found");
  validateMessages(JSON.parse(example[1]).messages);
});

test("rejects unsupported protocol features, malicious paths, and large inputs", () => {
  const media = structuredClone(messages);
  media[1].updateComponents.components[1] = { id: "title", component: "Image", url: "https://example.com/image" };
  assert.throws(() => validateMessages(media), /image data URI/);
  const fn = structuredClone(messages);
  fn[1].updateComponents.components[1].text = { "@call": "openUrl", args: {} };
  assert.throws(() => validateMessages(fn), /Unsupported A2UI function/);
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

test("supports pure formatters but rejects side effects and unverifiable action expressions", () => {
  const display = structuredClone(displayMessages);
  const heading = display[1].updateComponents.components.find((component) => component.id === "heading");
  heading.text = { "@call": "formatString", args: { value: "Hello ${/name}" } };
  display.push({ version: "1.0", updateDataModel: { surfaceId: "info", path: "/", value: { name: "Ada" } } });
  assert.doesNotThrow(() => validateMessages(display, { requireAction: false }));
  for (const expression of ["Hello ${/__proto__/x}", "Hello ${/name"]) {
    heading.text.args.value = expression;
    assert.throws(() => validateMessages(display, { requireAction: false }));
  }
  heading.text = { "@call": "openUrl", args: { url: "https://example.com" } };
  assert.throws(() => validateMessages(display, { requireAction: false }), /Unsupported A2UI function/);
  heading.text = { "@call": "formatString", args: { value: "Hello", extra: "unexpected" } };
  assert.throws(() => validateMessages(display, { requireAction: false }), /Invalid A2UI/);
  const form = structuredClone(messages);
  form[1].updateComponents.components[1].text = { "@call": "formatString", args: { value: "Hello ${relative}" } };
  assert.doesNotThrow(() => validateMessages(form));
  form[1].updateComponents.components[1].text = { "@call": "formatString", args: { value: "Hello" } };
  assert.doesNotThrow(() => validateMessages(form));
  form[1].updateComponents.components[5].action.event.context.name = { "@call": "formatString", args: { value: "Hello" } };
  assert.throws(() => validateMessages(form), /require each input/);
});

test("supports nested formatString expressions while blocking unsafe calls and paths", () => {
  const display = structuredClone(displayMessages);
  const heading = display[1].updateComponents.components.find((component) => component.id === "heading");
  heading.text = { "@call": "formatString", args: { value: "Amount ${formatNumber(value:${/amount}, decimals:2)}" } };
  assert.doesNotThrow(() => validateMessages(display, { requireAction: false }));
  heading.text.args.value = "Literal \\${notAnExpression}";
  assert.doesNotThrow(() => validateMessages(display, { requireAction: false }));
  for (const expression of [
    "${openUrl(url:'https://example.com')}",
    "${formatNumber(value:${/__proto__/x})}",
    "${regex(value:'a',pattern:'(a+)+')}",
    "${formatString(value:'${openUrl(url:1)}')}",
  ]) {
    heading.text.args.value = expression;
    assert.throws(() => validateMessages(display, { requireAction: false }));
  }
  const formatter = safeCatalog.functions.get("formatString");
  const context = new DataContext(new DataModel(), "/");
  assert.throws(() => formatter.execute({ value: "${openUrl(url:'https://example.com')}" }, context), /Unsupported A2UI function/);
  assert.throws(() => formatter.execute({ value: "${regex(value:'a',pattern:'(a+)+')}" }, context), /unsafe regex/);
});

test("accepts bounded literal audio and video data, and rejects unsafe media and posters", () => {
  const surface = validateMessages(mediaMessages);
  assert.deepEqual(validateAction(surface, action), action);
  const forged = structuredClone(action);
  forged.action.context.language = ["invalid"];
  assert.throws(() => validateAction(surface, forged), /Invalid choice/);
  for (const [component, mime, bytes] of [
    ["AudioPlayer", "audio/wav", Buffer.from("RIFF....WAVE")],
    ["AudioPlayer", "audio/mpeg", Buffer.from("ID3")],
    ["AudioPlayer", "audio/ogg", Buffer.from("OggS")],
    ["AudioPlayer", "audio/webm", Buffer.from([0x1a, 0x45, 0xdf, 0xa3])],
    ["AudioPlayer", "audio/mp4", Buffer.from("....ftyp")],
    ["Video", "video/webm", Buffer.from([0x1a, 0x45, 0xdf, 0xa3])],
    ["Video", "video/mp4", Buffer.from("....ftyp")],
  ]) {
    const example = surfaceWith([{ id: "root", component, url: `data:${mime};base64,${bytes.toString("base64")}` }]);
    assert.doesNotThrow(() => validateMessages(example, { requireAction: false }));
  }
  for (const [component, valid] of [["AudioPlayer", audioData], ["Video", videoData]]) {
    const example = surfaceWith([{ id: "root", component, url: valid }]);
    for (const bad of [
      "https://example.com/media", "blob:https://example.com/id", { "@path": "/media" },
      "data:image/svg+xml;base64,PHN2Zy8+", "data:audio/wav;base64,%%%",
      "data:video/mp4;base64,AAAA", `${valid.slice(0, -2)}!!`,
      `data:audio/wav;base64,${"A".repeat(8004)}`,
      component === "Video" ? audioData : videoData,
    ]) {
      example[1].updateComponents.components[0].url = bad;
      assert.throws(() => validateMessages(example, { requireAction: false }));
    }
    if (component === "Video") {
      example[1].updateComponents.components[0].url = valid;
      for (const bad of ["https://example.com/poster", { "@path": "/poster" }, "data:image/svg+xml;base64,PHN2Zy8+"]) {
        example[1].updateComponents.components[0].posterUrl = bad;
        assert.throws(() => validateMessages(example, { requireAction: false }));
      }
    }
  }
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

test("accepts bound action context values that contain @id and @type", () => {
  const form = surfaceWith([
    { id: "root", component: "Column", children: ["input", "submit"] },
    { id: "input", component: "TextField", label: "Value", value: { "@path": "/value" } },
    { id: "submit", component: "Button", child: "label", action: { event: { name: "go", context: {
      value: { "@path": "/value" }, entity: { "@path": "/entity" },
    } } } },
    { id: "label", component: "Text", text: "Submit" },
  ], {
    value: "ok",
    entity: { "@id": "node-1", "@type": "Thing", nested: { "@id": "nested-1", "@type": "NestedThing" } },
  });
  const surface = validateMessages(form);
  const submission = {
    version: "1.0", action: { name: "go", surfaceId: "main", sourceComponentId: "submit",
      timestamp: "2026-01-01T00:00:00.000Z", context: {
        value: "ok",
        entity: { "@id": "node-1", "@type": "Thing", nested: { "@id": "nested-1", "@type": "NestedThing" } },
      } },
  };
  assert.deepEqual(validateAction(surface, submission), submission);
});

test("keeps historical action-context nesting limit for root-bound values", () => {
  const nested = (levels) => {
    let value = { "@id": "leaf", "@type": "Leaf" };
    for (let i = 0; i < levels; i++) value = { next: value };
    return value;
  };
  const withinLimit = nested(20);
  const form = surfaceWith([
    { id: "root", component: "Column", children: ["submit"] },
    { id: "submit", component: "Button", child: "label", action: { event: { name: "go", context: { entity: { "@path": "/" } } } } },
    { id: "label", component: "Text", text: "Submit" },
  ], withinLimit);
  const surface = validateMessages(form);
  const valid = {
    version: "1.0", action: { name: "go", surfaceId: "main", sourceComponentId: "submit",
      timestamp: "2026-01-01T00:00:00.000Z", context: { entity: withinLimit } },
  };
  assert.deepEqual(validateAction(surface, valid), valid);

  const tooDeep = structuredClone(valid);
  tooDeep.action.context.entity = nested(21);
  assert.throws(() => validateAction(surface, tooDeep), (error) => {
    assert.equal(error?.message, "JSON nesting exceeds 24 levels");
    return true;
  });
});

test("rejects @id in directive positions while allowing it in data-derived action values", () => {
  const invalidDirective = surfaceWith([
    { id: "root", component: "Column", children: ["input", "submit"] },
    { id: "input", component: "TextField", label: "Value", value: { "@path": "/value" } },
    { id: "submit", component: "Button", child: "label", action: { event: { name: "go", context: { entity: { "@id": "/entity" } } } } },
    { id: "label", component: "Text", text: "Submit" },
  ], { value: "ok", entity: { "@id": "node-1", "@type": "Thing" } });
  assert.throws(() => validateMessages(invalidDirective), (error) => {
    assert.equal(error?.message, "Unsupported JSON property: @id");
    return true;
  });
});

function surfaceWith(components, data = {}) {
  return [
    { version: "1.0", createSurface: { surfaceId: "main", catalogId: messages[0].createSurface.catalogId } },
    { version: "1.0", updateComponents: { surfaceId: "main", components } },
    { version: "1.0", updateDataModel: { surfaceId: "main", path: "/", value: data } },
  ];
}

test("supports local modal triggers without authorizing trigger actions", () => {
  const surface = validateMessages(modalMessages);
  assert.deepEqual([...surface.actions.keys()], ["submit"]);
  const submission = {
    version: "1.0", action: { name: "confirm", surfaceId: "modal", sourceComponentId: "submit",
      timestamp: "2026-01-01T00:00:00.000Z", context: { name: "Ada" } },
  };
  assert.deepEqual(validateAction(surface, submission), submission);
  assert.throws(() => validateAction(surface, {
    version: "1.0", action: { ...submission.action, name: "open", sourceComponentId: "open", context: {} },
  }), /allowed button/);
  assert.equal(validateMessages(modalDisplayMessages, { requireAction: false }).actions.size, 0);

  const reused = structuredClone(modalMessages);
  reused[0].createSurface.components[3].children.push("open");
  assert.throws(() => validateMessages(reused), /cannot be reused/);
  const inputTrigger = structuredClone(modalMessages);
  inputTrigger[0].createSurface.components[0].trigger = "field";
  assert.throws(() => validateMessages(inputTrigger), /modal trigger/);
  const displayWithSubmit = structuredClone(modalMessages);
  assert.throws(() => validateMessages(displayWithSubmit, { requireAction: false }), /display-only/);

  const withTemplate = surfaceWith([
    { id: "root", component: "Column", children: ["dialog", "list"] },
    { id: "dialog", component: "Modal", trigger: "open", content: "content" },
    { id: "open", component: "Text", text: "Open" },
    { id: "content", component: "Text", text: "Details" },
    { id: "list", component: "List", children: { componentId: "item", path: "/items" } },
    { id: "item", component: "Text", text: { "@path": "name" } },
  ], { items: [{ name: "One" }] });
  assert.doesNotThrow(() => validateMessages(withTemplate, { requireAction: false }));
});

test("accepts omitted event context without accepting forged or invalid context", () => {
  const surface = validateMessages(emptyContextMessages);
  const submission = {
    version: "1.0", action: { name: "confirm", surfaceId: "empty", sourceComponentId: "root",
      timestamp: "2026-01-01T00:00:00.000Z", context: {} },
  };
  assert.deepEqual(validateAction(surface, submission), submission);
  submission.action.context.extra = "forged";
  assert.throws(() => validateAction(surface, submission), /context keys/);
  for (const context of [null, [], "invalid", 0]) {
    const invalid = structuredClone(emptyContextMessages);
    invalid[0].createSurface.components[0].action.event.context = context;
    assert.throws(() => validateMessages(invalid), /context must be an object/);
  }
});

test("accepts literal @path action context when it matches the button definition", () => {
  const form = surfaceWith([
    { id: "root", component: "Column", children: ["submit"] },
    { id: "submit", component: "Button", child: "label", action: { event: { name: "go", context: { "@path": "/e" } } } },
    { id: "label", component: "Text", text: "Submit" },
  ]);
  const surface = validateMessages(form);
  const submission = {
    version: "1.0", action: { name: "go", surfaceId: "main", sourceComponentId: "submit",
      timestamp: "2026-01-01T00:00:00.000Z", context: { "@path": "/e" } },
  };
  assert.deepEqual(validateAction(surface, submission), submission);
});

test("rejects forged literal @path context when the button does not define it", () => {
  const surface = validateMessages(emptyContextMessages);
  const payload = JSON.parse(`{
    "version":"1.0",
    "action":{
      "name":"confirm",
      "surfaceId":"empty",
      "sourceComponentId":"root",
      "timestamp":"2026-01-01T00:00:00.000Z",
      "context":{"@path":"/e"}
    }
  }`);
  assert.throws(() => validateAction(surface, payload), (error) => {
    assert.equal(error?.message, "Action context keys do not match the button");
    return true;
  });
});

test("rejects own __proto__ action-context keys from JSON.parse payloads", () => {
  const surface = validateMessages(emptyContextMessages);
  const payload = JSON.parse(`{
    "version":"1.0",
    "action":{
      "name":"confirm",
      "surfaceId":"empty",
      "sourceComponentId":"root",
      "timestamp":"2026-01-01T00:00:00.000Z",
      "context":{"__proto__":"polluted"}
    }
  }`);
  assert.throws(() => validateAction(surface, payload), (error) => {
    assert.equal(error?.message, "Unsupported JSON property: __proto__");
    return true;
  });
});

test("rejects reserved @checks and @accessibility keys in action context", () => {
  const surface = validateMessages(emptyContextMessages);
  for (const key of ["@checks", "@accessibility"]) {
    const payload = JSON.parse(`{
      "version":"1.0",
      "action":{
        "name":"confirm",
        "surfaceId":"empty",
        "sourceComponentId":"root",
        "timestamp":"2026-01-01T00:00:00.000Z",
        "context":{"${key}":true}
      }
    }`);
    assert.throws(() => validateAction(surface, payload), (error) => {
      assert.equal(error?.message, `Unsupported JSON property: ${key}`);
      return true;
    });
  }
});

test("validates literal and context-bound action userMessage", () => {
  const form = structuredClone(messages);
  const event = form[1].updateComponents.components.find((component) => component.id === "submit").action.event;
  event.userMessage = { "@path": "/name" };
  const surface = validateMessages(form);
  const submitted = structuredClone(action);
  submitted.action.userMessage = "Example";
  assert.deepEqual(validateAction(surface, submitted), submitted);
  submitted.action.userMessage = "Forged";
  assert.throws(() => validateAction(surface, submitted), /userMessage/);
  delete submitted.action.userMessage;
  assert.throws(() => validateAction(surface, submitted), /userMessage/);
  submitted.action.context.name = "";
  assert.doesNotThrow(() => validateAction(surface, submitted));
  event.userMessage = "Form submitted";
  submitted.action.userMessage = "Form submitted";
  assert.doesNotThrow(() => validateAction(validateMessages(form), submitted));
  event.userMessage = { "@path": "/other" };
  assert.throws(() => validateMessages(form), /must appear exactly once/);
  event.userMessage = { "@call": "formatString", args: { value: "Hello" } };
  submitted.action.userMessage = "Hello";
  assert.doesNotThrow(() => validateAction(validateMessages(form), submitted));

  form[2].updateDataModel.value.notice = "Fixed notice";
  event.context.notice = { "@path": "/notice" };
  event.userMessage = { "@path": "/notice" };
  submitted.action.context.notice = "Fixed notice";
  submitted.action.userMessage = "Fixed notice";
  assert.doesNotThrow(() => validateAction(validateMessages(form), submitted));
  submitted.action.context.notice = submitted.action.userMessage = "Forged";
  assert.throws(() => validateAction(validateMessages(form), submitted), /userMessage context/);
  event.context.notice = { "@path": "/name/0" };
  event.userMessage = { "@path": "/name/0" };
  assert.throws(() => validateMessages(form), /userMessage path .* overlaps/);
});

test("recomputes action context and userMessage expressions from submitted input", () => {
  const form = structuredClone(messages);
  const event = form[1].updateComponents.components.find((component) => component.id === "submit").action.event;
  const expression = { "@call": "formatString", args: { value: "Hello ${/name}" } };
  event.context.summary = expression;
  event.userMessage = expression;
  const surface = validateMessages(form);
  const submitted = structuredClone(action);
  submitted.action.context.summary = "Hello Example";
  submitted.action.userMessage = "Hello Example";
  assert.deepEqual(validateAction(surface, submitted), submitted);
  submitted.action.context.summary = "Forged";
  assert.throws(() => validateAction(surface, submitted), /does not match its expression/);
  submitted.action.context.summary = "Hello Example";
  submitted.action.userMessage = "Forged";
  assert.throws(() => validateAction(surface, submitted), /userMessage/);
  delete event.context.tests;
  assert.throws(() => validateMessages(form), /require each input/);
  event.context.tests = { "@path": "/tests" };
  event.context.alias = { "@path": "/" };
  assert.throws(() => validateMessages(form), /overlapping bindings/);
  delete event.context.alias;
  event.context.summary = { "@call": "openUrl", args: { url: "https://example.com" } };
  assert.throws(() => validateMessages(form), /Unsupported A2UI function/);
});

test("supports fixed lists, cards, tabs, dividers and icons in display-only mode", () => {
  const display = surfaceWith([
    { id: "root", component: "List", children: ["card", "tabs"], direction: "horizontal", align: "center" },
    { id: "card", component: "Card", child: "icon" },
    { id: "icon", component: "Icon", name: "favoriteOff" },
    { id: "tabs", component: "Tabs", tabs: [{ title: "First", child: "divider" }, { title: "Second", child: "text" }] },
    { id: "divider", component: "Divider", axis: "vertical" },
    { id: "text", component: "Text", text: "Hello" },
  ]);
  const surface = validateMessages(display, { requireAction: false });
  assert.equal(surface.actions.size, 0);
  assert.throws(() => validateMessages(display), /At least one Button/);
  assert.throws(() => validateAction(surface, action), /allowed button/);

  for (const name of [{ svgPath: "M0 0" }, { "@path": "/icon" }, { svgPath: { "@path": "/iconPath" } }]) {
    const valid = structuredClone(display);
    valid[1].updateComponents.components[2].name = name;
    assert.doesNotThrow(() => validateMessages(valid, { requireAction: false }));
  }
  for (const name of ["notAnIcon", { svgPath: "M0 0", extra: true }]) {
    const invalid = structuredClone(display);
    invalid[1].updateComponents.components[2].name = name;
    assert.throws(() => validateMessages(invalid, { requireAction: false }));
  }
});

test("supports bounded display templates with relative item bindings", () => {
  const display = surfaceWith([
    { id: "root", component: "List", children: { componentId: "row", path: "/items" } },
    { id: "row", component: "Row", children: ["name", "details"] },
    { id: "name", component: "Text", text: { "@path": "name" } },
    { id: "details", component: "Text", text: { "@call": "formatString", args: { value: "Item ${name}" } } },
  ], { items: [{ name: "Alpha" }, { name: "Beta" }] });
  assert.doesNotThrow(() => validateMessages(display, { requireAction: false }));
  assert.throws(() => validateMessages(display), /At least one Button/);

  const large = structuredClone(display);
  large[2].updateDataModel.value.items = Array.from({ length: 32 }, () => ({ name: "x" }));
  assert.doesNotThrow(() => validateMessages(large, { requireAction: false }));
  large[2].updateDataModel.value.items = Array.from({ length: 33 }, () => ({ name: "x" }));
  assert.throws(() => validateMessages(large, { requireAction: false }), /at most 32 items/);
  large[2].updateDataModel.value.items = { name: "not an array" };
  assert.throws(() => validateMessages(large, { requireAction: false }), /at most 32 items/);
  const sparse = structuredClone(display);
  sparse.push({ version: "1.0", updateDataModel: { surfaceId: "main", path: "/items/100", value: { name: "x" } } });
  assert.throws(() => validateMessages(sparse, { requireAction: false }), /at most 32 items/);
  const invalidPath = structuredClone(display);
  invalidPath[1].updateComponents.components[0].children.path = "/__proto__/items";
  assert.throws(() => validateMessages(invalidPath, { requireAction: false }), /forbidden path/);
  const nested = structuredClone(display);
  nested[1].updateComponents.components[1].children = { componentId: "name", path: "items" };
  nested[2].updateDataModel.value.items = [{ items: [{ name: "One" }] }, { items: [{ name: "Two" }] }];
  assert.doesNotThrow(() => validateMessages(nested, { requireAction: false }));
  nested[2].updateDataModel.value.items = Array.from({ length: 5 }, () => ({ items: Array.from({ length: 32 }, () => ({ name: "x" })) }));
  assert.throws(() => validateMessages(nested, { requireAction: false }), /expanded template items/);
  const relativeRoot = structuredClone(display);
  relativeRoot[1].updateComponents.components[0].children.path = "items";
  assert.throws(() => validateMessages(relativeRoot, { requireAction: false }), /absolute JSON pointer/);
  const shared = structuredClone(display);
  shared[1].updateComponents.components[1].children.push("name");
  assert.throws(() => validateMessages(shared, { requireAction: false }), /reuse component|Invalid A2UI/);
  const unsafe = structuredClone(display);
  unsafe[1].updateComponents.components[2].text["@path"] = "../__proto__/name";
  assert.throws(() => validateMessages(unsafe, { requireAction: false }), /forbidden path/);
  const many = surfaceWith([
    { id: "root", component: "Column", children: [] },
  ]);
  const manyComponents = many[1].updateComponents.components;
  for (let i = 0; i < 5; i++) {
    manyComponents[0].children.push(`list${i}`);
    manyComponents.push(
      { id: `list${i}`, component: "List", children: { componentId: `item${i}`, path: `/items${i}` } },
      { id: `item${i}`, component: "Text", text: "Item" },
    );
    if (i === 3) assert.doesNotThrow(() => validateMessages(many, { requireAction: false }));
  }
  assert.throws(() => validateMessages(many, { requireAction: false }), /exceeds 4 templates/);
});

test("supports read-only templates in forms without exposing mutable template inputs", () => {
  const form = structuredClone(messages);
  const components = form[1].updateComponents.components;
  components[0].children.unshift("list");
  components.push(
    { id: "list", component: "List", children: { componentId: "item", path: "/items" } },
    { id: "item", component: "Text", text: { "@path": "name" } },
  );
  form[2].updateDataModel.value.items = [{ name: "Alpha" }];
  assert.deepEqual(validateAction(validateMessages(form), action), action);

  const mutable = structuredClone(form);
  for (const path of ["/items/0/name", "//items//00/name", "///"]) {
    mutable[1].updateComponents.components.find((component) => component.id === "name").value["@path"] = path;
    assert.throws(() => validateMessages(mutable), /cannot overlap an input binding/);
  }
  const nestedMutable = structuredClone(form);
  Object.assign(nestedMutable[1].updateComponents.components.find((component) => component.id === "item"),
    { component: "List", children: { componentId: "nestedItem", path: "/tests" } });
  delete nestedMutable[1].updateComponents.components.find((component) => component.id === "item").text;
  nestedMutable[1].updateComponents.components.push({ id: "nestedItem", component: "Text", text: "Nested" });
  assert.throws(() => validateMessages(nestedMutable), /cannot overlap an input binding/);
  const actionInTemplate = structuredClone(form);
  const templateItem = actionInTemplate[1].updateComponents.components.find((component) => component.id === "item");
  Object.assign(templateItem, { component: "Button", child: "templateLabel", action: { event: { name: "x", context: {} } } });
  delete templateItem.text;
  actionInTemplate[1].updateComponents.components.push({ id: "templateLabel", component: "Text", text: "Click" });
  assert.throws(() => validateMessages(actionInTemplate), /Template children cannot contain actions or form inputs/);
  const relativeInput = structuredClone(form);
  relativeInput[1].updateComponents.components.find((component) => component.id === "name").value["@path"] = "name";
  assert.throws(() => validateMessages(relativeInput), /absolute/);
});

test("display-only mode rejects all answer-producing components even if replaced later", () => {
  for (const component of [
    { component: "Button", child: "label", action: { event: { name: "go", context: {} } } },
    { component: "TextField", label: "Text", value: { "@path": "/x" } },
    { component: "CheckBox", label: "Check", value: { "@path": "/x" } },
    { component: "ChoicePicker", options: [], value: { "@path": "/x" } },
    { component: "Slider", max: 10, value: { "@path": "/x" } },
    { component: "DateTimeInput", value: { "@path": "/x" } },
  ]) {
    const display = surfaceWith([{ id: "root", ...component }, { id: "root", component: "Text", text: "replacement" }]);
    assert.throws(() => validateMessages(display, { requireAction: false }), /display-only/);
  }
});

test("accepts only literal base64 raster images with matching signatures", () => {
  const image = surfaceWith([{ id: "root", component: "Image", url: "" }]);
  const component = image[1].updateComponents.components[0];
  for (const [mime, bytes] of [
    ["png", [...Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=", "base64")]],
    ["jpeg", [255, 216, 255, 217]],
    ["gif", [...Buffer.from("GIF89a")]],
    ["webp", [...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]],
  ]) {
    component.url = `data:image/${mime};base64,${Buffer.from(bytes).toString("base64")}`;
    assert.doesNotThrow(() => validateMessages(image, { requireAction: false }));
  }
  for (const url of [
    "https://example.com/image.png", { "@path": "/image" },
    "data:image/svg+xml;base64,PHN2Zy8+", "data:image/png;base64,%%%",
    "data:image/png;base64,R0lGODlh", "data:image/png;base64,iVBORw0KGgo",
    `data:image/gif;base64,${Buffer.from([199, 73, 70, 56, 57, 97]).toString("base64")}`,
    `data:image/png;base64,${"A".repeat(8004)}`,
  ]) {
    component.url = url;
    assert.throws(() => validateMessages(image, { requireAction: false }));
  }
});

test("supports validated media bindings that cannot be changed by form inputs", () => {
  const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=";
  const display = surfaceWith([
    { id: "root", component: "Column", children: ["image", "audio", "video"] },
    { id: "image", component: "Image", url: { "@path": "/media/image" } },
    { id: "audio", component: "AudioPlayer", url: { "@path": "/media/audio" } },
    { id: "video", component: "Video", url: { "@path": "/media/video" }, posterUrl: { "@path": "/media/image" } },
  ], { media: { image, audio: audioData, video: videoData } });
  assert.doesNotThrow(() => validateMessages(display, { requireAction: false }));
  const bad = structuredClone(display);
  bad[2].updateDataModel.value.media.image = "https://example.com/image.png";
  assert.throws(() => validateMessages(bad, { requireAction: false }), /image data URI/);
  const form = structuredClone(messages);
  form[1].updateComponents.components.push({ id: "image", component: "Image", url: { "@path": "/name" } });
  form[2].updateDataModel.value.name = image;
  assert.throws(() => validateMessages(form), /cannot overlap an input binding/);
});

function inputForm(input, dataValue, contextPath = "/value") {
  const form = surfaceWith([
    { id: "root", component: "Column", children: ["input", "submit"] },
    { id: "input", ...input, value: { "@path": "/value" } },
    { id: "submit", component: "Button", child: "label", action: { event: { name: "go", context: { value: { "@path": contextPath } } } } },
    { id: "label", component: "Text", text: "Submit" },
  ], { value: dataValue });
  const submission = {
    version: "1.0", action: { name: "go", surfaceId: "main", sourceComponentId: "submit",
      timestamp: "2026-01-01T00:00:00.000Z", context: { value: dataValue } },
  };
  return { form, submission };
}

test("validates A2UI input checks using the official validation functions", () => {
  for (const [name, extra, valid, invalid] of [
    ["required", {}, "hello", ""],
    ["length", { min: 2, max: 4 }, "abc", "a"],
    ["regex", { pattern: "^[a-z]+$" }, "abc", "123"],
    ["email", {}, "a@example.com", "not-an-email"],
    ["numeric", { min: 3, max: 7 }, 5, 2],
  ]) {
    const component = name === "numeric" ? { component: "Slider", max: 10 } : { component: "TextField", label: "Value" };
    const { form, submission } = inputForm(component, valid);
    form[1].updateComponents.components[1]["@checks"] = [
      { condition: { "@call": name, args: { value: { "@path": "/value" }, ...extra } }, message: "Invalid entry" },
    ];
    const surface = validateMessages(form);
    assert.deepEqual(validateAction(surface, submission), submission);
    submission.action.context.value = invalid;
    assert.throws(() => validateAction(surface, submission), /Invalid input for value: Invalid entry/);
  }
  const choice = inputForm({
    component: "ChoicePicker", options: [{ label: "One", value: "one" }],
    "@checks": [{ condition: { "@call": "required", args: { value: { "@path": "/value" } } }, message: "" }],
  }, ["one"]);
  const surface = validateMessages(choice.form);
  assert.doesNotThrow(() => validateAction(surface, choice.submission));
  choice.submission.action.context.value = [];
  assert.throws(() => validateAction(surface, choice.submission), /Invalid input for value/);
});

test("validates logical combinations of input checks", () => {
  const { form, submission } = inputForm({ component: "TextField", label: "Value" }, "abc");
  const input = form[1].updateComponents.components[1];
  const value = { "@path": "/value" };
  input["@checks"] = [{ condition: { "@call": "and", args: { values: [
    { "@call": "required", args: { value } },
    { "@call": "or", args: { values: [
      { "@call": "length", args: { value, min: 3 } },
      { "@call": "not", args: { value: { "@call": "regex", args: { value, pattern: "^[a-z]+$" } } } },
    ] } },
  ] } }, message: "Invalid combination" }];
  const surface = validateMessages(form);
  assert.doesNotThrow(() => validateAction(surface, submission));
  submission.action.context.value = "ab";
  assert.throws(() => validateAction(surface, submission), /Invalid combination/);
  submission.action.context.value = "12";
  assert.doesNotThrow(() => validateAction(surface, submission));
  submission.action.context.value = "";
  assert.throws(() => validateAction(surface, submission), /Invalid combination/);

  const other = structuredClone(form);
  other[1].updateComponents.components[1]["@checks"][0].condition.args.values[0].args.value["@path"] = "/other";
  assert.throws(() => validateMessages(other), /own input binding/);
  const unsafe = structuredClone(form);
  unsafe[1].updateComponents.components[1]["@checks"][0].condition.args.values[1].args.values[1].args.value.args.pattern = "(a+)+";
  assert.throws(() => validateMessages(unsafe), /unsafe regex/);
  const constant = structuredClone(form);
  constant[1].updateComponents.components[1]["@checks"][0].condition = { "@call": "and", args: { values: [true, false] } };
  assert.throws(() => validateMessages(constant), /own input binding/);

  const checkbox = inputForm({ component: "CheckBox", label: "Agree", "@checks": [
    { condition: { "@path": "/value" }, message: "Agreement required" },
  ] }, true);
  const checkboxSurface = validateMessages(checkbox.form);
  assert.doesNotThrow(() => validateAction(checkboxSurface, checkbox.submission));
  checkbox.submission.action.context.value = false;
  assert.throws(() => validateAction(checkboxSurface, checkbox.submission), /Agreement required/);
});

test("rejects action context bindings that overlap mutable inputs", () => {
  const { form } = inputForm({ component: "TextField", label: "Name" }, "");
  const button = form[1].updateComponents.components.find((component) => component.id === "submit");
  button.action.event.context = { parent: { "@path": "/" } };
  assert.throws(() => validateMessages(form), /overlapping bindings/);

  button.action.event.context = { parent: { "@path": "/other" } };
  assert.doesNotThrow(() => validateMessages(form));
});

test("validates cross-field input and button checks against submitted values", () => {
  const form = structuredClone(messages);
  const components = form[1].updateComponents.components;
  const name = components.find((component) => component.id === "name");
  const button = components.find((component) => component.id === "submit");
  name["@checks"] = [{ condition: { "@call": "or", args: { values: [
    { "@call": "required", args: { value: { "@path": "/name" } } },
    { "@path": "/tests" },
  ] } }, message: "Name or agreement required" }];
  button["@checks"] = [{ condition: { "@call": "and", args: { values: [
    { "@call": "required", args: { value: { "@path": "/name" } } },
    { "@path": "/tests" },
  ] } }, message: "Complete both fields" }];
  const surface = validateMessages(form);
  const submitted = structuredClone(action);
  assert.doesNotThrow(() => validateAction(surface, submitted));
  submitted.action.context.tests = false;
  assert.throws(() => validateAction(surface, submitted), /Invalid button check: Complete both fields/);
  submitted.action.context.name = "";
  assert.throws(() => validateAction(surface, submitted), /Name or agreement required/);

  const missing = structuredClone(form);
  delete missing[1].updateComponents.components.find((component) => component.id === "submit").action.event.context.tests;
  assert.throws(() => validateMessages(missing), /must include checked input/);
  const unbound = structuredClone(form);
  unbound[1].updateComponents.components.find((component) => component.id === "submit")["@checks"][0]
    .condition.args.values[1]["@path"] = "/name/other";
  assert.throws(() => validateMessages(unbound), /overlaps an input binding/);
  const modal = structuredClone(modalMessages);
  modal[0].createSurface.components.find((component) => component.id === "open")["@checks"] = button["@checks"];
  assert.throws(() => validateMessages(modal), /Modal trigger buttons cannot have checks/);
});

test("validates checks against immutable model values rather than forged context", () => {
  const form = structuredClone(messages);
  const button = form[1].updateComponents.components.find((component) => component.id === "submit");
  button["@checks"] = [{ condition: { "@path": "/allowed" }, message: "Not allowed" }];
  button.action.event.context.allowed = { "@path": "/allowed" };
  form[2].updateDataModel.value.allowed = true;
  const submitted = structuredClone(action);
  submitted.action.context.allowed = true;
  assert.doesNotThrow(() => validateAction(validateMessages(form), submitted));
  submitted.action.context.allowed = false;
  assert.throws(() => validateAction(validateMessages(form), submitted), /immutable model/);
  form[2].updateDataModel.value.allowed = false;
  assert.throws(() => validateAction(validateMessages(form), submitted), /Not allowed/);
  button["@checks"] = [{ condition: { "@call": "and", args: { values: [true, false] } } }];
  assert.throws(() => validateAction(validateMessages(form), submitted), /Invalid button check/);
});

test("supports logical and validation functions in dynamic accessibility properties", () => {
  const display = surfaceWith([{
    id: "root", component: "Text", text: "Visible",
    "@accessibility": { hidden: { "@call": "and", args: { values: [
      { "@path": "/hidden" }, { "@call": "not", args: { value: false } },
    ] } } },
  }], { hidden: false });
  assert.doesNotThrow(() => validateMessages(display, { requireAction: false }));
  const hidden = display[1].updateComponents.components[0]["@accessibility"];
  hidden.hidden = { "@call": "not", args: { value: { "@call": "regex", args: {
    value: { "@path": "/name" }, pattern: "^[a-z]+$",
  } } } };
  assert.doesNotThrow(() => validateMessages(display, { requireAction: false }));
  hidden.hidden.args.value.args.pattern = "(a+)+";
  assert.throws(() => validateMessages(display, { requireAction: false }), /unsafe regex/);
});

test("checks regular expressions before unvalidated messages reach the renderer", () => {
  for (const key of ["@call", "call"]) {
    const expression = { [key]: "regex", args: { value: "test", pattern: "^[a-z]+$" } };
    assert.doesNotThrow(() => validateRegexCalls([expression]));
    expression.args.pattern = "(a+)+";
    assert.throws(() => validateRegexCalls([expression]), /unsafe regex/);
    delete expression.args.pattern;
    assert.throws(() => validateRegexCalls([expression]), /Invalid regex arguments/);
  }
});

test("rejects unsafe or unverifiable input checks", () => {
  const { form } = inputForm({ component: "TextField", label: "Value" }, "");
  const input = form[1].updateComponents.components[1];
  const button = form[1].updateComponents.components[2];
  const check = { condition: { "@call": "required", args: { value: { "@path": "/value" } } } };
  input["@checks"] = [check];
  assert.doesNotThrow(() => validateMessages(form));
  check.condition.args.value["@path"] = "/other";
  assert.throws(() => validateMessages(form), /own input binding/);
  check.condition.args.value["@path"] = "/value";
  button.action.event.context = {};
  assert.throws(() => validateMessages(form), /must include checked input/);
  delete button.action.event.context;
  assert.throws(() => validateMessages(form), /must include checked input/);
  button.action.event.context = { value: { "@path": "/value" }, parent: { "@path": "/" } };
  assert.throws(() => validateMessages(form), /overlapping bindings/);
  button.action.event.context = { value: { "@path": "/value" } };
  input["@checks"] = [{ condition: { "@call": "regex", args: { value: { "@path": "/value" }, pattern: "(a+)+" } } }];
  assert.throws(() => validateMessages(form), /unsafe regex/);
  input["@checks"] = [{ condition: { "@call": "openUrl", args: { value: { "@path": "/value" } } } }];
  assert.throws(() => validateMessages(form), /Unsupported A2UI function/);
  input["@checks"] = Array.from({ length: 9 }, () => check);
  assert.throws(() => validateMessages(form), /at most 8 rules/);
});

test("validates slider numbers, bounds, steps and forged overlapping bindings", () => {
  const { form, submission } = inputForm({ component: "Slider", min: -1, max: 1, steps: 4 }, 0.5);
  const surface = validateMessages(form);
  assert.deepEqual(validateAction(surface, submission), submission);
  for (const value of ["0.5", null, -1.1, 1.1, 0.25]) {
    const forged = structuredClone(submission);
    forged.action.context.value = value;
    assert.throws(() => validateAction(surface, forged), /Invalid slider/);
  }
  const defaultMin = inputForm({ component: "Slider", max: 10 }, 0);
  const defaultSurface = validateMessages(defaultMin.form);
  defaultMin.submission.action.context.value = -0.01;
  assert.throws(() => validateAction(defaultSurface, defaultMin.submission), /Invalid slider/);
  for (const properties of [{ min: 2, max: 1 }, { max: 10, steps: 0 }, { min: { "@path": "/min" }, max: 10 }]) {
    assert.throws(() => validateMessages(inputForm({ component: "Slider", ...properties }, 0).form), /slider/);
  }
  const overlap = inputForm({ component: "Slider", max: 10 }, 2, "/");
  assert.throws(() => validateAction(validateMessages(overlap.form), overlap.submission), /overlaps/);
  const nested = inputForm({ component: "Slider", max: 10 }, 2);
  nested.form[1].updateComponents.components[1].value = { "@path": "/value/0" };
  nested.form[1].updateComponents.components.push({
    id: "choice", component: "ChoicePicker", options: [{ label: "One", value: "1" }], value: { "@path": "/value" },
  });
  nested.submission.action.context.value = ["1"];
  assert.throws(() => validateAction(validateMessages(nested.form), nested.submission), /overlaps/);
  const root = inputForm({ component: "Slider", max: 10 }, 2, "/other");
  root.form[1].updateComponents.components[1].value = { "@path": "/" };
  assert.throws(() => validateAction(validateMessages(root.form), root.submission), /overlaps/);
});

test("treats numeric-looking object keys as distinct JSON Pointer segments", () => {
  const form = structuredClone(messages);
  const components = form[1].updateComponents.components;
  components.find((component) => component.id === "name").value = { "@path": "/1" };
  components.find((component) => component.id === "language").value = { "@path": "/01" };
  const event = components.find((component) => component.id === "submit").action.event;
  event.context.name = { "@path": "/1" };
  event.context.language = { "@path": "/01" };
  const model = form[2].updateDataModel.value;
  model["1"] = "Alice";
  model["01"] = ["ts"];
  delete model.name;
  delete model.language;
  const surface = validateMessages(form);
  const submission = structuredClone(action);
  submission.action.context.name = "Alice";
  submission.action.context.language = ["ts"];
  delete submission.action.userMessage;
  assert.deepEqual(validateAction(surface, submission), submission);
});

test("reports A2UI 1.0 field names for a number picker", () => {
  const { form, submission } = inputForm({ component: "Slider", minValue: 0, maxValue: 100 }, 50);
  const components = form[1].updateComponents.components;
  components.push({ id: "title", component: "Text", text: "Choose a number", variant: "h2" });
  assert.throws(() => validateMessages(form), /Slider uses min and max/);
  const slider = components.find((component) => component.id === "input");
  delete slider.minValue;
  delete slider.maxValue;
  Object.assign(slider, { min: 0, max: 100, steps: 100 });
  assert.throws(() => validateMessages(form), /Text variant must be body or caption/);
  delete components.find((component) => component.id === "title").variant;
  const surface = validateMessages(form);
  submission.action.context.value = 75;
  assert.deepEqual(validateAction(surface, submission), submission);
});

test("validates date, time and local date-time submissions and bounds", () => {
  const cases = [
    [{ component: "DateTimeInput", min: "2024-02-01", max: "2024-03-01" }, "2024-02-29", ["2024-02-30", "2024-01-31", "2024-03-02", "12:00", 12]],
    [{ component: "DateTimeInput", enableTime: true, min: "09:30", max: "17:00" }, "12:15", ["09:29", "17:01", "25:00", "2024-02-29"]],
    [{ component: "DateTimeInput", enableDate: true, enableTime: true, min: "2024-02-29T09:30", max: "2024-03-01T17:00" }, "2024-02-29T10:00:00", ["2024-02-29T09:29", "2024-03-01T17:01", "2024-02-30T10:00", "2024-02-29T10:00Z"]],
  ];
  for (const [component, valid, invalid] of cases) {
    const { form, submission } = inputForm(component, valid);
    const surface = validateMessages(form);
    assert.deepEqual(validateAction(surface, submission), submission);
    submission.action.context.value = "";
    assert.doesNotThrow(() => validateAction(surface, submission));
    for (const value of invalid) {
      submission.action.context.value = value;
      assert.throws(() => validateAction(surface, submission), /Invalid date\/time/);
    }
  }
  for (const component of [
    { component: "DateTimeInput", enableDate: false, enableTime: false },
    { component: "DateTimeInput", min: "2023-02-29" },
    { component: "DateTimeInput", min: "2024-03-01", max: "2024-02-01" },
  ]) assert.throws(() => validateMessages(inputForm(component, "").form), /date\/time|enable date/);
});

test("validates data-bound date bounds using trusted submitted input values", () => {
  const { form, submission } = inputForm({ component: "DateTimeInput", min: { "@path": "/start" }, max: { "@path": "/end" } }, "2024-02-29");
  const components = form[1].updateComponents.components;
  components[0].children.unshift("start");
  components.push({ id: "start", component: "DateTimeInput", label: "Start", value: { "@path": "/start" } });
  const event = components.find((component) => component.id === "submit").action.event;
  event.context.start = { "@path": "/start" };
  Object.assign(form[2].updateDataModel.value, { start: "2024-02-01", end: "2024-03-01" });
  submission.action.context.start = "2024-02-01";
  const surface = validateMessages(form);
  assert.doesNotThrow(() => validateAction(surface, submission));
  submission.action.context.start = "2024-03-01";
  assert.throws(() => validateAction(surface, submission), /Invalid date\/time/);
  submission.action.context.start = "2024-01-01";
  submission.action.context.value = "2024-03-02";
  assert.throws(() => validateAction(surface, submission), /Invalid date\/time/);
  delete event.context.start;
  assert.throws(() => validateMessages(form), /must include date\/time bound/);
  event.context.start = { "@path": "/start" };
  components.find((component) => component.id === "input").min = { "@path": "/" };
  assert.throws(() => validateMessages(form), /overlaps an input binding/);
});

test("keeps input-bound date bounds optional when initial bound values are empty or missing", () => {
  for (const data of [{ start: "", end: "" }, { start: "" }, {}]) {
    const { form } = inputForm({ component: "DateTimeInput", min: { "@path": "/start" }, max: { "@path": "/end" } }, "");
    const components = form[1].updateComponents.components;
    components[0].children.unshift("start");
    components[0].children.unshift("end");
    components.push({ id: "start", component: "DateTimeInput", label: "Start", value: { "@path": "/start" } });
    components.push({ id: "end", component: "DateTimeInput", label: "End", value: { "@path": "/end" } });
    const event = components.find((component) => component.id === "submit").action.event;
    event.context.start = { "@path": "/start" };
    event.context.end = { "@path": "/end" };
    form[2].updateDataModel.value = { value: "", ...data };
    assert.doesNotThrow(() => validateMessages(form));
  }
});

test("date/time bounds bound to inputs stay compatible when opposite bound is empty", () => {
  const { form, submission } = inputForm({ component: "DateTimeInput", min: { "@path": "/start" }, max: { "@path": "/end" } }, "2024-02-29");
  const components = form[1].updateComponents.components;
  components[0].children.unshift("start");
  components[0].children.unshift("end");
  components.push({ id: "start", component: "DateTimeInput", label: "Start", value: { "@path": "/start" } });
  components.push({ id: "end", component: "DateTimeInput", label: "End", value: { "@path": "/end" } });
  const event = components.find((component) => component.id === "submit").action.event;
  event.context.start = { "@path": "/start" };
  event.context.end = { "@path": "/end" };
  Object.assign(form[2].updateDataModel.value, { start: "2024-02-01", end: "2024-03-01" });
  const surface = validateMessages(form);
  submission.action.context.start = "2024-02-01";
  submission.action.context.end = "2024-03-01";
  assert.doesNotThrow(() => validateAction(surface, submission));

  submission.action.context.value = "";
  submission.action.context.start = "";
  submission.action.context.end = "";
  assert.doesNotThrow(() => validateAction(surface, submission));

  submission.action.context.value = "2024-02-29";
  submission.action.context.start = "";
  submission.action.context.end = "";
  assert.doesNotThrow(() => validateAction(surface, submission));
  submission.action.context.start = "2024-02-01";
  submission.action.context.end = "";
  assert.doesNotThrow(() => validateAction(surface, submission));
  submission.action.context.start = "";
  submission.action.context.end = "2024-03-01";
  assert.doesNotThrow(() => validateAction(surface, submission));

  submission.action.context.start = "2024-02-30";
  submission.action.context.end = "";
  assert.throws(() => validateAction(surface, submission), /Invalid date\/time/);
  submission.action.context.start = "";
  submission.action.context.end = "2024-03-32";
  assert.throws(() => validateAction(surface, submission), /Invalid date\/time/);
});

test("keeps DateTime alias bindings consistent and rejects conflicts", () => {
  const { form, submission } = inputForm({ component: "DateTimeInput", min: { "@path": "/start" }, max: { "@path": "/end" } }, "2024-02-29");
  const components = form[1].updateComponents.components;
  components[0].children.unshift("start");
  components[0].children.unshift("end");
  components.push({ id: "start", component: "DateTimeInput", label: "Start", value: { "@path": "/start" } });
  components.push({ id: "end", component: "DateTimeInput", label: "End", value: { "@path": "/end" } });
  const event = components.find((component) => component.id === "submit").action.event;
  event.context.start = { "@path": "/start" };
  event.context.end = { "@path": "/end" };
  event.context.zValue = { "@path": "/value" };
  Object.assign(form[2].updateDataModel.value, { start: "2024-02-01", end: "2024-03-01" });
  const surface = validateMessages(form);
  submission.action.context.start = "2024-02-01";
  submission.action.context.end = "2024-03-01";
  submission.action.context.zValue = "2024-02-29";
  assert.doesNotThrow(() => validateAction(surface, submission));

  submission.action.context.value = "2024-02-30";
  submission.action.context.zValue = "2024-02-30";
  assert.throws(() => validateAction(surface, submission), /Invalid date\/time value for zValue/);

  submission.action.context.value = "2024-02-29";
  submission.action.context.zValue = "2024-03-01";
  assert.throws(() => validateAction(surface, submission), /conflicting values for \/value/);
});

test("uses the last context key for DateTime alias value errors", () => {
  const { form, submission } = inputForm({ component: "DateTimeInput" }, "2024-02-29");
  const event = form[1].updateComponents.components.find((component) => component.id === "submit").action.event;
  event.context.aValue = { "@path": "/value" };
  event.context.zValue = { "@path": "/value" };
  const surface = validateMessages(form);
  submission.action.context.value = "2024-02-30";
  submission.action.context.aValue = "2024-02-30";
  submission.action.context.zValue = "2024-02-30";
  assert.throws(() => validateAction(surface, submission), /Invalid date\/time value for zValue/);
});

test("rejects conflicting action context values when multiple keys bind one non-date input", () => {
  const { form, submission } = inputForm({ component: "TextField", label: "Value" }, "initial");
  const event = form[1].updateComponents.components.find((component) => component.id === "submit").action.event;
  event.context.alias = { "@path": "/value" };
  const surface = validateMessages(form);
  submission.action.context.alias = "initial";
  assert.doesNotThrow(() => validateAction(surface, submission));

  submission.action.context.alias = "forged";
  assert.throws(() => validateAction(surface, submission), /conflicting values for \/value/);
});
