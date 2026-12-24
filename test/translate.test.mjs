import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { MessageProcessor } from "@a2ui/web_core";
import { demoMessages } from "../demo.ts";
import { safeCatalog } from "../expressions.ts";
import { CATALOG, validateAction, validateMessages } from "../protocol.ts";
import { translateArguments } from "../translate.ts";
import * as examples from "./example.mjs";

function show(args) {
  return validateMessages(translateArguments(args, true).messages);
}

function render(args) {
  return validateMessages(translateArguments(args, false).messages, { requireAction: false });
}

function components(surface) {
  return new Map(surface.messages.flatMap((message) => (message.createSurface ?? message.updateComponents)?.components ?? [])
    .map((component) => [component.id, component]));
}

function submit(surface, context) {
  const [sourceComponentId, expected] = [...surface.actions][0];
  return validateAction(surface, {
    version: "1.0",
    action: { name: expected.name, surfaceId: surface.surfaceId, sourceComponentId, timestamp: "2026-01-01T00:00:00.000Z", context },
  });
}

test("valid messages pass through translation unchanged", () => {
  const interactive = ["messages", "inlineAdvancedMessages", "advancedMessages", "mediaMessages", "modalMessages",
    "emptyContextMessages", "logicalCheckMessages", "buttonCheckMessages", "actionExpressionMessages"];
  const display = ["displayMessages", "modalDisplayMessages", "modalTextTriggerMessages", "templateMessages",
    "nestedTemplateMessages", "dynamicIconMessages", "mediaDisplayMessages", "dynamicMediaMessages"];
  for (const name of interactive) assert.deepEqual(translateArguments({ messages: examples[name] }, true).messages, examples[name], name);
  for (const name of display) assert.deepEqual(translateArguments({ messages: examples[name] }, false).messages, examples[name], name);
  assert.deepEqual(translateArguments({ messages: demoMessages }, true).messages, demoMessages);
});

test("ready choice forms preserve defaults and intentionally omitted context", () => {
  const messages = [{ version: "1.0", createSurface: { surfaceId: "main", catalogId: CATALOG, dataModel: { choice: [] },
    components: [
      { id: "root", component: "Column", children: ["choice", "go"] },
      { id: "choice", component: "ChoicePicker", value: { "@path": "/choice" }, options: [{ label: "One", value: "one" }] },
      { id: "go", component: "Button", child: "label", action: { event: { name: "continue" } } },
      { id: "label", component: "Text", text: "Continue" },
    ],
  } }];
  assert.deepEqual(validateMessages(messages).actions.get("go").context, {});
  const surface = show({ messages });
  assert.deepEqual(surface.messages, messages);
  assert.deepEqual(submit(surface, {}).action.context, {});

  messages[0].createSurface.dataModel.enabled = true;
  messages[0].createSurface.components[1]["@checks"] = [];
  messages[0].createSurface.components[2]["@checks"] = [{ condition: { "@path": "/enabled" } }];
  assert.deepEqual(validateMessages(messages).actions.get("go").context, {});
  assert.deepEqual(show({ messages }).messages, messages);
});

test("chat Markdown becomes a display card without any A2UI JSON", () => {
  const markdown = "## 对比\n\n| 语言 | 类型 |\n| --- | --- |\n| TypeScript | 静态 |\n\n```sh\necho ${HOME}\n```";
  const surface = render({ text: markdown });
  const [text] = [...components(surface).values()].filter((component) => component.component === "Text");
  assert.equal(text.text.args.value, markdown.replace("${", "\\${"));
  assert.equal(translateArguments({ text: markdown }, false).fallbackText, markdown);
  // Plain strings in the messages slot are treated the same way.
  const texts = (args) => [...components(render(args)).values()].map((component) => component.text).filter(Boolean);
  assert.deepEqual(texts({ messages: "- one\n- two" }), ["- one\n- two"]);
  assert.deepEqual(texts("Just a sentence."), ["Just a sentence."]);
  const long = "段落\n\n".repeat(3000);
  assert.equal(texts({ text: long }).join("\n\n"), long.trim());
});

test("a question with a Markdown list becomes a submittable choice form", () => {
  const single = show({ text: "选哪种语言？\n\n1. TypeScript\n2. Python" });
  assert.deepEqual(submit(single, { answer: ["Python"] }).action.context, { answer: ["Python"] });
  const multiple = show({ text: "Pick tools\n- [ ] eslint\n- [ ] prettier" });
  submit(multiple, { answer: ["eslint", "prettier"] });
  assert.equal(components(multiple).get("answer").variant, "multipleSelection");
  submit(show({ text: "项目叫什么名字？" }), { answer: "demo" });
});

test("older A2UI dialects, nesting and aliases are translated", () => {
  const nested = {
    messages: [{ type: "card", title: "新项目", children: [
      { type: "heading", text: "配置" },
      "填写后提交",
      { type: "input", label: "名称", value: { path: "/name" } },
      { type: "select", label: "语言", options: ["ts", "py"] },
      { type: "range", label: "级别", minValue: 0, maxValue: 10, step: 1 },
      { type: "button", label: "创建", style: "fancy" },
    ] }],
  };
  assert.throws(() => validateMessages(nested.messages));
  const surface = show(nested);
  const context = surface.actions.values().next().value.context;
  assert.deepEqual(Object.keys(context).sort(), ["name", "级别", "语言"].sort());

  const legacy = show({ messages: [
    { surfaceUpdate: { surfaceId: "old", components: [
      { id: "root", component: { Column: { children: { explicitList: ["user-name", "go"] } } } },
      { id: "user-name", component: { TextField: { label: { literalString: "Name" }, value: { path: "/user" } } } },
      { id: "go", component: { Button: { child: "go-label", action: { name: "go", context: [{ key: "user", value: { path: "/user" } }] } } } },
      { id: "go-label", component: { Text: { text: { literalString: "Go" } } } },
    ] } },
    { beginRendering: { surfaceId: "old", root: "root" } },
  ] });
  assert.deepEqual(submit(legacy, { user: "Ada" }).action.context, { user: "Ada" });
  assert.ok(components(legacy).has("user_name"));

  const fenced = "```json\n[{\"version\":\"0.9\",\"updateComponents\":{\"components\":[{\"id\":\"root\",\"component\":\"Text\",\"text\":\"Hi\",\"variant\":\"h2\"},]}}]\n```";
  assert.equal(components(render({ messages: fenced })).get("root").text, "## Hi");
});

test("extended node types become blocks and unusable media become text", () => {
  const surface = render({ messages: [
    { type: "table", columns: ["Name", "Stars"], rows: [["pi", 5]] },
    { type: "stat", label: "Total", value: 42, delta: "+12%" },
    { type: "image", url: "https://example.com/a.png", alt: "架构图" },
    { type: "button", label: "Ignored on display cards" },
  ] });
  const all = [...components(surface).values()];
  assert.deepEqual(all.filter((component) => component.component === "Block").map((component) => component.spec.type), ["table", "stat"]);
  assert.ok(all.some((component) => component.text === "架构图"));
  assert.ok(!all.some((component) => component.component === "Button"));
});

test("no dsh-genui style node loses its content", () => {
  const nodes = [
    { type: "grid", cols: 2, items: [{ type: "stat", label: "Revenue", value: "MARK1" }] },
    { type: "accordion", items: [{ title: "Sec", items: [{ type: "text", content: "MARK2" }] }] },
    { type: "diff", diffs: [{ path: "a.ts", oldText: "old", newText: "MARK3" }] },
    { type: "mermaid", code: "graph TD\nMARK4-->B" },
    { type: "json", value: { "@type": "MARK5" } },
    { type: "quiz", question: "MARK6", options: ["a", "b"] },
    { type: "file-tree", items: [{ name: "src", children: [{ name: "MARK7" }] }] },
    { type: "chart", series: [{ label: "A", data: [{ label: "MARK8", value: 7 }] }] },
    { type: "list", items: ["MARK9", { title: "MARK10", desc: "d" }] },
    { type: "card", eyebrow: "MARK11", items: ["MARK12"] },
    { type: "column", children: ["MARK13"] },
    { type: "made-up", payload: "MARK14" },
  ];
  nodes.forEach((node, index) => {
    const translated = translateArguments({ messages: [node, { type: "text", text: "tail ${HOME}" }] }, false);
    validateMessages(translated.messages, { requireAction: false });
    const marks = JSON.stringify(node).match(/MARK\d+/g);
    for (const mark of marks) assert.ok(JSON.stringify(translated.messages).includes(mark), `node ${index} lost ${mark}`);
  });
  assert.ok(translateArguments({ messages: [{ type: "mermaid", code: "x" }] }, false).notes.some((note) => /mermaid/.test(note)));
});

test("broken JSON is repaired or rejected, never shown as source", () => {
  for (const messages of [
    '[{"type":"text","text":"对"别名路径"判定失败"}]',
    '[{"type":"column","children":[{"type":"text","text":"ALPHA"}]}',
    '[{"type"："text"，"text":"ALPHA"}]',
    '[{"type":"text","text":"C:\\Projects\\x"}]',
    '[{"type":"text","text":"ALPHA"}]}',
  ]) {
    const translated = translateArguments({ messages }, false);
    validateMessages(translated.messages, { requireAction: false });
    assert.ok(translated.notes.some((note) => /repaired/.test(note)), messages);
    assert.ok(!JSON.stringify(translated.messages).includes('\\"type\\"'), messages);
  }
  assert.throws(() => translateArguments({ messages: '[{"type": text text}]' }, false), /not valid JSON/);
  assert.ok(render({ messages: "[x] done" }));
});

test("content wrapped the way tool bridges wrap it is unwrapped", () => {
  const items = [{ type: "text", content: "ALPHA" }];
  for (const args of [{ items }, { spec: { items } }, { arguments: JSON.stringify({ items }) }, { messages: [{ title: "T", children: items }] }]) {
    assert.ok(JSON.stringify(render(args).messages).includes("ALPHA"), JSON.stringify(args));
  }
});

test("only a list that answers a question becomes choices", () => {
  const picker = (text) => [...components(show({ text })).values()].find((component) => component.component === "ChoicePicker");
  assert.equal(picker("我已完成：\n1. 修复解析\n2. 增加测试\n\n要继续发布吗？"), undefined);
  assert.equal(picker("改动如下：\n- a\n- b"), undefined);
  assert.deepEqual(picker("选一个方案：\n- **方案A** — 快\n- **方案B** — 稳").options.map((option) => option.label), ["方案A — 快", "方案B — 稳"]);
  assert.ok(picker("Which one?\n- a\n- b"));
  const multiple = components(show({ messages: [{ type: "choices", title: "Q", mode: "multi", items: [{ label: "A", hint: "便宜" }, { label: "B" }] }] }));
  const choices = [...multiple.values()].find((component) => component.component === "ChoicePicker");
  assert.equal(choices.variant, "multipleSelection");
  assert.equal(choices.options[0].label, "A — 便宜");
});

test("keeps background lists and uses the list attached to the choice prompt", () => {
  const form = show({ text: "已完成：\n1. 修复解析\n2. 增加测试\n\n请选择发布方案：\n- 快速发布\n- 分批发布" });
  const all = [...components(form).values()];
  assert.deepEqual(all.find((component) => component.component === "ChoicePicker").options.map(({ value }) => value), ["快速发布", "分批发布"]);
  assert.ok(all.some((component) => component.component === "Text" && component.text?.includes?.("1. 修复解析\n2. 增加测试")));
  assert.deepEqual(submit(form, { answer: ["分批发布"] }).action.context, { answer: ["分批发布"] });
  for (const [text, expected] of [
    ["Which approach do you prefer?\n- Fast\n- Staged\n\nWhichever you choose, I will:\n- Run tests\n- Tag the release", ["Fast", "Staged"]],
    ["请选择发布方案：\n- 快速发布\n- 分批发布\n\n选定后我会：\n- 运行测试\n- 打标签", ["快速发布", "分批发布"]],
    ["本次改了筛选逻辑：\n1. 修复解析\n2. 增加测试\n\n要继续发布吗？", undefined],
  ]) {
    const picker = [...components(show({ text })).values()].find((component) => component.component === "ChoicePicker");
    assert.deepEqual(picker?.options.map(({ value }) => value), expected);
  }
});

test("code examples and negative numbers in questions are not choices", () => {
  for (const text of [
    "How should this example change?\n\n```md\nWhich values?\n- [ ] 10\n- [ ] 20\n```",
    "Which negative value could work?\n-10\n-20",
  ]) {
    const form = show({ text });
    const all = components(form);
    assert.equal(all.get("answer").component, "TextField");
    assert.ok([...all.values()].some((component) => component.text === text));
    assert.deepEqual(submit(form, { answer: "A different value" }).action.context, { answer: "A different value" });
  }
});

test("inline code choices submit the literal notation shown to the user", () => {
  const form = show({ text: "Which method?\n- `__init__`\n- `__new__`" });
  assert.deepEqual(components(form).get("answer").options, [
    { label: "__init__", value: "__init__" }, { label: "__new__", value: "__new__" },
  ]);
  assert.deepEqual(submit(form, { answer: ["__init__"] }).action.context, { answer: ["__init__"] });
});

test("chat lists never invent, split or drop choices", () => {
  for (const text of [
    "Which Python version?\n3.9\n3.12",
    "Which one?\ne.g. the first\ne.g. the second",
    "Which plan?\n1. Basic\n   - one user\n2. Pro\n   - ten users",
    "Which plan?\n- Basic\n- Pro\n  recommended\n- Team",
  ]) {
    const all = components(show({ text }));
    assert.equal(all.get("answer").component, "TextField", text);
    assert.ok([...all.values()].some((component) => component.text === text), text);
  }
  const values = (text) => components(show({ text })).get("answer").options.map((option) => option.value);
  assert.deepEqual(values("哪个方案？\n1.快速\n2、分批"), ["快速", "分批"]);
  assert.deepEqual(values("  - [ ] a\n  - [ ] b"), ["a", "b"]);
  assert.deepEqual(values("Which?\n- 2**10\n- name__icontains\n- **`__init__`** hook"),
    ["2**10", "name__icontains", "__init__ hook"]);
});

test("tab-indented code and unindented Markdown list continuations are not choices", () => {
  for (const text of [
    "Which plan?\n- Basic\n- Pro\nincludes ten seats",
    "Which plan?\n\n\t- Basic\n\t- Pro",
  ]) {
    const all = components(show({ text }));
    assert.equal(all.get("answer").component, "TextField");
    assert.ok([...all.values()].some((component) => component.text === text));
  }
});

test("code spans with interior tick runs and repeated operators keep their answer values", () => {
  const form = show({ text: "Which notation?\n- `a``b`\n- 2**10 + 3**2" });
  assert.deepEqual(components(form).get("answer").options.map(({ value }) => value), ["a``b", "2**10 + 3**2"]);
  assert.deepEqual(submit(form, { answer: ["a``b"] }).action.context, { answer: ["a``b"] });
});

test("bold without surrounding spaces does not leak asterisks into answers", () => {
  const form = show({ text: "选哪个？\n- **快速**发布\n- 分批**稳妥**\n- **推荐**Redis" });
  assert.deepEqual(components(form).get("answer").options.map(({ value }) => value), ["快速发布", "分批稳妥", "推荐Redis"]);
});

test("emphasis around code does not consume delimiters inside literal answers", () => {
  const form = show({ text: "Which glob?\n- **`**/*.test.ts`**\n- __Use `__tests__` instead__" });
  assert.deepEqual(components(form).get("answer").options, [
    { label: "**/*.test.ts", value: "**/*.test.ts" },
    { label: "Use __tests__ instead", value: "Use __tests__ instead" },
  ]);
  assert.deepEqual(submit(form, { answer: ["**/*.test.ts"] }).action.context, { answer: ["**/*.test.ts"] });
});

test("choices written with interpolation syntax still render a form", () => {
  for (const option of ["`${HOME}`", "$`{HOME}`", "$**{HOME}**"]) {
    const text = `Which syntax?\n- ${option}\n- \`$HOME\``;
    const form = show({ text });
    const all = components(form);
    assert.equal(all.get("answer").component, "TextField");
    assert.equal(translateArguments({ text }, true).fallbackText, text);
    assert.ok([...all.values()].some((component) =>
      component.component === "Text" && (component.text?.args?.value ?? component.text) === text.replace("${", "\\${")));
    assert.deepEqual(submit(form, { answer: "${HOME}" }).action.context, { answer: "${HOME}" });
  }
});

test("loose buttons stay distinguishable and each returns the answers", () => {
  const form = show({ messages: [
    { type: "input", label: "Note" }, { type: "button", label: "Approve" }, { type: "button", child: "Reject" },
  ] });
  assert.deepEqual([...form.actions.values()].map((action) => [action.name, Object.keys(action.context)]),
    [["Approve", ["Note"]], ["Reject", ["Note"]]]);
});

test("loose buttons infer safe action names from inline and forward label references", () => {
  const form = show({ messages: [
    { type: "input", label: "Note" },
    { id: "approve", type: "button", child: { type: "text", text: "Approve" } },
    { id: "reject", type: "button", child: "rejectLabel" },
    { id: "rejectLabel", type: "text", text: "Reject" },
    { id: "home", type: "button", label: "Show ${HOME}" },
    { id: "details", type: "button", label: "Details ".repeat(260) },
  ] });
  for (const [id, name] of [["approve", "Approve"], ["reject", "Reject"], ["home", "home"], ["details", "details"]]) {
    assert.equal(form.actions.get(id).name, name);
    const { action } = validateAction(form, { version: "1.0", action: {
      name, surfaceId: form.surfaceId, sourceComponentId: id, timestamp: "2026-01-01T00:00:00Z", context: { Note: "Example" },
    } });
    assert.deepEqual(action.context, { Note: "Example" });
  }
});

test("layout containers keep a body written as content or text", () => {
  for (const node of [{ type: "section", title: "Summary", content: "BODY" }, { type: "box", text: "BODY" }]) {
    assert.ok([...components(render({ messages: [node] })).values()].some((component) => component.text === "BODY"), node.type);
  }
});

test("empty child slots do not hide layout text or turn it into a component reference", () => {
  const surface = render({ components: [
    { id: "one", type: "section", children: [], text: "literal" },
    { id: "two", type: "box", child: null, content: "Body" },
    { id: "three", type: "row", text: { "@path": "/summary" } },
    { id: "literal", type: "text", text: "A separate component" },
  ], dataModel: { summary: "Bound body" } });
  const all = components(surface);
  assert.deepEqual(["one", "two", "three"].map((id) => all.get(all.get(id).children[0])?.text),
    ["literal", "Body", { "@path": "/summary" }]);
  assert.ok(all.get("root").children.includes("literal"));
});

test("auto-submit does not replace existing components or lose colliding field names", () => {
  const children = ["autoSubmit", "autoSubmitLabel", "autoContent"].map((id) => ({ id, type: "text", text: id }));
  for (const path of ["/b", "/a/b", "/a_b"]) children.push({ type: "input", label: path, value: { "@path": path } });
  const form = show({ messages: [{ id: "root", type: "card", children }] });
  const ids = components(form);
  for (const id of ["autoSubmit", "autoSubmitLabel", "autoContent"]) assert.equal(ids.get(id).text, id);
  const context = form.actions.values().next().value.context;
  assert.deepEqual(Object.values(context).map((value) => value["@path"]).sort(), ["/a/b", "/a_b", "/b"]);
  const answers = Object.fromEntries(Object.entries(context).map(([key, value]) => [key, value["@path"]]));
  assert.deepEqual(submit(form, answers).action.context, answers);
});

test("loose inputs cannot share an inferred path or take an explicit binding", () => {
  for (const explicit of [false, true]) {
    const first = { id: "one", type: "input", label: "email", value: "one@example.test" };
    const second = { id: "email", type: "input", label: "email", ...(explicit ? { value: { "@path": "/email" } } : {}) };
    for (const messages of [[first, second], [second, first]]) {
      const form = show({ messages });
      const fields = components(form);
      const firstPath = fields.get("one").value["@path"];
      const secondPath = fields.get("email").value["@path"];
      assert.notEqual(firstPath, secondPath);
      if (explicit) assert.equal(secondPath, "/email");
      assert.equal(form.messages[0].createSurface.dataModel[firstPath.slice(1)], first.value);
      const action = form.actions.values().next().value;
      const answers = Object.fromEntries(Object.entries(action.context).map(([key, value]) => [key, value["@path"]]));
      assert.deepEqual(submit(form, answers).action.context, answers);
    }
  }
});

test("normalizes the final value when a data update writes directly to an input", () => {
  const data = [
    { path: "/name", value: 42, expected: "42" },
    { path: "/name", value: null, expected: "" },
    { path: "/person", value: { name: 90, title: "Keep me" }, expected: "90" },
  ];
  for (const { path, value, expected } of data) {
    const binding = path === "/person" ? "/person/name" : "/name";
    const form = show({ messages: [
      { version: "1.0", createSurface: { surfaceId: "form", catalogId: CATALOG, components: [
        { id: "root", component: "TextField", label: "Name", value: { "@path": binding } },
      ] } },
      { version: "1.0", updateDataModel: { surfaceId: "form", path, value } },
    ] });
    const processor = new MessageProcessor([safeCatalog]);
    try {
      assert.deepEqual(processor.processMessagesWithErrors(form.messages), []);
      const model = processor.getSurfaces().get(form.surfaceId).dataModel;
      assert.equal(model.get(binding), expected);
      if (path === "/person") assert.equal(model.get("/person/title"), "Keep me");
      submit(form, { name: model.get(binding) });
    } finally {
      processor.dispose();
    }
  }
});

test("preserves a data deletion with no value", () => {
  const messages = [
    { version: "1.0", createSurface: { surfaceId: "main", catalogId: CATALOG, dataModel: { a: "Remove" },
      components: [{ id: "root", component: "Text", text: "Keep" }] } },
    { version: "1.0", updateDataModel: { surfaceId: "main", path: "/a" } },
  ];
  assert.deepEqual(render({ messages }).messages, messages);
});

test("keeps references distinct when loosely written component IDs normalize to the same spelling", () => {
  const messages = [
    { createSurface: { components: [
      { id: "root", component: "Column", children: ["a-b", "a_b"] },
      { id: "a-b", component: "Text", text: "First" },
      { id: "a_b", component: "Text", text: "Second" },
    ] } },
    { updateComponents: { components: [{ id: "a-b", component: "Text", text: "Updated" }] } },
  ];
  const surface = render({ messages });
  const all = components(surface);
  assert.deepEqual(all.get("root").children.map((id) => all.get(id).text), ["Updated", "Second"]);
  assert.equal(all.get("a_b").text, "Second");
});

test("literal nested children do not become IDs or get replaced by generated components", () => {
  const surface = render({ messages: [
    { type: "column", children: ["text2", "Plain content", "one-word", "explicit-id"] },
    { id: "explicit-id", type: "text", text: "Explicit component" },
  ] });
  const all = components(surface);
  const column = all.get(all.get("root").children[0]);
  assert.deepEqual(column.children.map((id) => all.get(id).text),
    ["text2", "Plain content", "one-word", "Explicit component"]);
});

test("keeps literal 1.0 action context even when its key matches an input", () => {
  const messages = structuredClone(examples.messages);
  const button = messages[1].updateComponents.components.find((component) => component.id === "submit");
  button.action.event.context.name = { path: "/name" };
  const form = show({ messages });
  assert.deepEqual(form.messages, messages);
  const context = { ...examples.action.action.context, name: { path: "/name" } };
  assert.deepEqual(submit(form, context).action.context, context);
});

test("display-only conversion preserves required children when removing a button action", () => {
  const button = (label) => ({ type: "button", label });
  const translated = translateArguments({ messages: [
    { type: "card", child: button("Card label") },
    { type: "tabs", tabs: [{ title: "Overview", child: button("Tab label") }] },
  ] }, false);
  const all = components(validateMessages(translated.messages, { requireAction: false }));
  assert.ok(![...all.values()].some((component) => component.component === "Button"));
  const card = [...all.values()].find((component) => component.component === "Card");
  const tabs = [...all.values()].find((component) => component.component === "Tabs");
  for (const [id, label] of [[card.child, "Card label"], [tabs.tabs[0].child, "Tab label"]]) {
    const child = all.get(id);
    const rendered = child?.children ? all.get(child.children[0]) : child;
    assert.equal(rendered?.text, label);
  }
  assert.ok(translated.notes?.some((note) => /button/i.test(note)));
});

test("does not retarget explicit surface IDs or combine distinct surfaces", () => {
  const create = (surfaceId, text) => ({ version: "1.0", createSurface: {
    surfaceId, catalogId: CATALOG, components: [{ id: "root", component: "Text", text }],
  } });
  const main = create("main", "Overview");
  assert.throws(() => render({ messages: [main, create("other", "Metrics")] }), /surface/i);
  for (const operation of [
    { updateComponents: { components: [{ id: "root", component: "Text", text: "Metrics" }] } },
    { updateDataModel: { path: "/text", value: "Metrics" } },
  ]) {
    const body = Object.values(operation)[0];
    assert.ok(render({ messages: [main, { version: "1.0", ...operation }] }));
    body.surfaceId = "other";
    assert.throws(() => render({ messages: [main, { version: "1.0", ...operation }] }), /surface/i);
  }
});

test("an unsupported surface deletion is not silently discarded", () => {
  const messages = [
    { version: "1.0", createSurface: { surfaceId: "main", catalogId: CATALOG,
      components: [{ id: "root", component: "Text", text: "Overview" }] } },
    { version: "1.0", deleteSurface: { surfaceId: "main" } },
  ];
  assert.throws(() => render({ messages }), /Only createSurface, updateComponents and updateDataModel/);
});

test("ready text and display payloads within protocol limits are not shortened", () => {
  const nearLimit = {
    id: "root", component: "Column", children: Array.from({ length: 6 }, (_, index) => `t${index}`),
  };
  for (const length of [7850, 8000]) {
    const messages = [{ version: "1.0", createSurface: {
      surfaceId: "main", catalogId: CATALOG, components: [
        nearLimit, ...nearLimit.children.map((id) => ({ id, component: "Text", text: "x".repeat(length) })),
      ],
    } }];
    validateMessages(messages, { requireAction: false });
    const translated = translateArguments({ messages }, false);
    assert.equal(translated.notes, undefined);
    assert.deepEqual(translated.messages, messages);
  }
  const unshrinkable = [{ version: "1.0", createSurface: { surfaceId: "main", catalogId: CATALOG,
    components: [{ id: "root", component: "Text", text: "Overview" }],
    dataModel: Object.fromEntries(Array.from({ length: 7 }, (_, index) => [`asset${index}`, `data:${"x".repeat(7990)}`])),
  } }];
  assert.throws(() => render({ messages: unshrinkable }), /exceed 48 KiB/);
  assert.deepEqual(translateArguments({ messages: unshrinkable }, false), { messages: unshrinkable, fallbackText: "Overview" });
});

test("oversized display cards keep shared children and report actual merges", () => {
  const texts = Array.from({ length: 95 }, (_, index) => ({ id: `t${index}`, type: "text", text: `item${index};` }));
  const translated = translateArguments({ messages: [
    { id: "root", type: "column", children: [...texts.map(({ id }) => id), "summary"] },
    { id: "summary", type: "card", child: "t1" }, ...texts,
  ] }, false);
  const all = components(validateMessages(translated.messages, { requireAction: false }));
  assert.equal(all.get(all.get("summary").child)?.text, "item1;");
  assert.ok(all.size <= 96);
  assert.ok(translated.notes?.some((note) => /merged/.test(note)));
});

test("fallback text retains displayed literal interpolation syntax", () => {
  const translated = translateArguments({ messages: [{ type: "text", text: "Use ${HOME}." }] }, false);
  assert.equal(translated.fallbackText, "Use ${HOME}.");
});

test("oversized display cards are shortened instead of rejected", () => {
  const many = render({ messages: Array.from({ length: 150 }, (_, i) => ({ type: "text", text: `item${i};` })) });
  assert.ok(components(many).size <= 96);
  const joined = JSON.stringify(many.messages);
  for (let i = 0; i < 150; i++) assert.ok(joined.includes(`item${i};`), `lost item${i}`);
  const table = translateArguments({ messages: [{ type: "table", columns: ["a"], rows: Array.from({ length: 500 }, () => ["x".repeat(30)]) }] }, false);
  validateMessages(table.messages, { requireAction: false });
  assert.ok(table.notes.some((note) => /kept 100 of 500/.test(note)));
  const long = translateArguments({ text: "很长的中文内容段落。\n\n".repeat(4000) }, false);
  validateMessages(long.messages, { requireAction: false });
  assert.ok(long.notes.some((note) => /48 KiB/.test(note)));
});

test("missing submit buttons, checked bindings and initial values are filled in", () => {
  const form = show({ messages: [{ components: [
    { id: "agree", component: "CheckBox", label: "同意", value: { "@path": "/agree" } },
  ] }] });
  assert.deepEqual(submit(form, { agree: true }).action.context, { agree: true });
  assert.equal(form.messages[0].createSurface.dataModel.agree, false);

  const checked = structuredClone(examples.messages);
  checked[1].updateComponents.components[2]["@checks"] = [{
    condition: { "@call": "required", args: { value: { "@path": "/name" } } }, message: "required",
  }];
  delete checked[1].updateComponents.components[5].action.event.context.name;
  assert.throws(() => validateMessages(checked), /exactly once/);
  assert.ok(show({ messages: checked }).actions.get("submit").context.name);
});

test("translation never turns a password field into a plain input", () => {
  for (const field of [{ type: "password", label: "Password" }, { type: "input", inputType: "password", label: "Key" }]) {
    assert.throws(() => show({ messages: [field] }), /Sensitive or obscured/);
  }
});

test("review regressions: secrets, literal data, shrinking and repair cost", () => {
  assert.throws(() => show({ messages: [{ component: "TextField", type: "password", label: "Example" }] }), /Sensitive or obscured/);

  const literal = structuredClone(examples.messages);
  literal[1].updateComponents.components[5].action.event.context.metadata = { path: "/example" };
  assert.deepEqual(translateArguments({ messages: literal }, true).messages, literal);
  // ...also when nothing else in the form uses @path.
  const bare = [{ version: "1.0", createSurface: { surfaceId: "s", catalogId: examples.messages[0].createSurface.catalogId, components: [
    { id: "root", component: "Button", child: "label", action: { event: { name: "go", context: { metadata: { path: "/example" } } } } },
    { id: "label", component: "Text", text: "Go" },
  ] } }];
  assert.deepEqual(translateArguments({ messages: bare }, true).messages, bare);
  const mixed = structuredClone(examples.messages);
  mixed[1].updateComponents.components[5].action.event.context.name = { path: "/name" };
  mixed[1].updateComponents.components[5].action.event.userMessage = { path: "/name" };
  assert.deepEqual(show({ messages: mixed }).actions.get("submit").context.name, { "@path": "/name" });
  const literalBesideInput = structuredClone(examples.messages);
  literalBesideInput[1].updateComponents.components[5].action.event.context.metadata = { path: "/name" };
  assert.deepEqual(translateArguments({ messages: literalBesideInput }, true).messages, literalBesideInput);
  const noContext = [{ type: "input", label: "N", value: { "@path": "/name" } },
    { version: "1.0", updateComponents: { components: [
      { id: "go", component: "Button", child: "goLabel", action: { event: { name: "go", userMessage: { path: "/name" } } } },
      { id: "goLabel", component: "Text", text: "Go" },
    ] } }];
  assert.ok(show({ messages: noContext }).actions.get("go").userMessage);

  const markdown = "```sh\ncat ${/project}\n```";
  const [code] = components(render({ text: markdown })).values();
  assert.equal(code.text.args.value, markdown.replace("${", "\\${"));
  const long = components(render({ text: "Intro\n```sh\n" + 'printf "${/foo}"\n\n'.repeat(450) + "```" }));
  const parts = [...long.values()].filter((component) => component.component === "Text").map((component) => component.text.args?.value ?? component.text);
  assert.ok(parts.length > 1);
  for (const part of parts) assert.equal((part.match(/^```/gm)?.length ?? 0) % 2, 0, "every part keeps its code fence closed");
  assert.equal(parts.join("\n").match(/printf/g).length, 450);

  const nested = '${formatString(value:"' + "x".repeat(3950) + "${/name} " + "x".repeat(50) + '")}';
  const fitted = translateArguments({ messages: [{ version: "1.0", createSurface: { surfaceId: "s", catalogId: examples.messages[0].createSurface.catalogId,
    dataModel: { name: "n" }, components: [
      { id: "root", component: "Column", children: ["expr", "big"] },
      { id: "expr", component: "Text", text: { "@call": "formatString", args: { value: nested } } },
      { id: "big", component: "Block", spec: { type: "table", rows: [Array(8).fill("y".repeat(6500))] } },
    ] } }] }, false);
  validateMessages(fitted.messages, { requireAction: false });

  const wide = translateArguments({ messages: [{ type: "table", rows: [Array(8).fill("x".repeat(6500))] }] }, false);
  validateMessages(wide.messages, { requireAction: false });
  const key = "k".repeat(200);
  const bound = translateArguments({ messages: [{ version: "1.0", createSurface: { surfaceId: "s", catalogId: examples.messages[0].createSurface.catalogId,
    dataModel: { [key]: "Caption" }, components: [
      { id: "root", component: "Column", children: ["bound", "big"] },
      { id: "bound", component: "Text", text: { "@path": `/${key}` } },
      { id: "big", component: "Block", spec: { type: "table", rows: Array.from({ length: 4 }, () => Array(100).fill("y".repeat(150))) } },
    ] } }] }, false);
  validateMessages(bound.messages, { requireAction: false });
  assert.deepEqual(bound.messages[0].createSurface.components[1].text, { "@path": `/${key}` });

  const emoji = translateArguments({ messages: [{ type: "svg", code: `<svg><!--${"a".repeat(7890)}😀--></svg>` }, { type: "text", text: "段落😀".repeat(4000) }] }, false);
  assert.doesNotMatch(JSON.stringify(emoji.messages), /\\ud[89a-f][0-9a-f]{2}|\p{Surrogate}/iu);

  const huge = `[${'{"type":"text","text":"hi"},'.repeat(16000)}]`;
  const started = performance.now();
  translateArguments({ messages: huge }, false);
  assert.ok(performance.now() - started < 4000, "JSON repair must stay linear");
});

test("the bundled skill examples pass validation", async () => {
  const skill = await readFile(new URL("../skills/a2ui-cards/SKILL.md", import.meta.url), "utf8");
  const blocks = [...skill.matchAll(/```json\r?\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
  assert.equal(blocks.length, 3);
  for (const messages of blocks) {
    const interactive = messages[0].createSurface.surfaceId === "form";
    validateMessages(messages, { requireAction: interactive });
    assert.deepEqual(translateArguments({ messages }, interactive).messages, messages);
  }
});

test("oversized inline media is replaced instead of rejected", () => {
  const image = (id) => ({ id, component: "Image", url: "data:image/png;base64,iVBORw0KGgo" + "A".repeat(7945) });
  const ids = Array.from({ length: 7 }, (_, i) => `i${i}`);
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG,
    components: [{ id: "root", component: "Column", children: ids }, ...ids.map(image)],
  } }] }, false);
  const surface = validateMessages(translated.messages, { requireAction: false });
  assert.ok(translated.notes.some((note) => /replaced 1 oversized media component\b/.test(note)));
  assert.equal([...components(surface).values()].filter((component) => component.component === "Image").length, 6);
});

test("only the largest inline media are replaced, and text is kept when that is enough", () => {
  const image = (id, length) => ({ id, component: "Image", url: "data:image/png;base64,iVBORw0KGgo" + "A".repeat(length) });
  const text = "word ".repeat(200);
  const ids = Array.from({ length: 9 }, (_, i) => `big${i}`);
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG,
    components: [{ id: "root", component: "Column", children: ["note", "small", ...ids] },
      { id: "note", component: "Text", text }, image("small", 21), ...ids.map((id) => image(id, 5801))],
  } }] }, false);
  const all = components(validateMessages(translated.messages, { requireAction: false }));
  assert.equal(ids.filter((id) => all.get(id).component === "Image").length, 8);
  assert.equal(all.get("small").component, "Image");
  assert.equal(all.get("note").text, text);
  assert.ok(!translated.notes.some((note) => /shortened/.test(note)));
});

test("an inline video poster counts towards the limit when the video URL is bound", () => {
  const image = (length) => "data:image/png;base64,iVBORw0KGgo" + "A".repeat(length);
  const images = Array.from({ length: 6 }, (_, index) => ({ id: `i${index}`, component: "Image", url: image(6945) }));
  const video = { id: "video", component: "Video", url: { "@path": "/video" }, posterUrl: image(7945) };
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG, dataModel: { video: examples.videoData },
    components: [{ id: "root", component: "Column", children: [...images.map(({ id }) => id), video.id] }, ...images, video],
  } }] }, false);
  const all = components(validateMessages(translated.messages, { requireAction: false }));
  assert.equal(all.get(video.id).component, "Text");
  for (const image of images) assert.deepEqual(all.get(image.id), image);
  assert.ok(translated.notes.some((note) => /replaced 1 oversized media component\b/.test(note)));
});

test("oversized inline media bound through the data model is dropped instead of rejected", () => {
  const inline = "data:image/png;base64,iVBORw0KGgo" + "A".repeat(7945);
  const ids = Array.from({ length: 7 }, (_, index) => `i${index}`);
  const dataModel = Object.fromEntries(ids.map((id) => [id, inline]));
  const image = (id) => ({ id, component: "Image", url: { "@path": `/${id}` } });
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG, dataModel,
    components: [{ id: "root", component: "Column", children: ids }, ...ids.map(image)],
  } }] }, false);
  const all = components(validateMessages(translated.messages, { requireAction: false }));
  assert.ok(translated.notes.some((note) => /removed 1 oversized media binding stored in the data model\b/.test(note)));
  assert.equal([...all.values()].filter((component) => component.component === "Image").length, 6);
  assert.equal(Object.values(translated.messages[0].createSurface.dataModel).filter((value) => value === null).length, 1);
});

test("a data model media binding shared by several components is dropped as one", () => {
  const inline = "data:image/png;base64,iVBORw0KGgo" + "A".repeat(7945);
  const keys = Array.from({ length: 7 }, (_, index) => `k${index}`);
  const dataModel = Object.fromEntries(keys.map((key) => [key, inline]));
  const bodies = keys.flatMap((key, index) => [
    { id: `a${index}`, component: "Image", url: { "@path": `/${key}` } },
    { id: `b${index}`, component: "Image", url: { "@path": `/${key}` } },
  ]);
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG, dataModel,
    components: [{ id: "root", component: "Column", children: bodies.map(({ id }) => id) }, ...bodies],
  } }] }, false);
  const surface = validateMessages(translated.messages, { requireAction: false });
  const all = components(surface);
  assert.ok(translated.notes.some((note) => /removed 1 oversized media binding stored in the data model\b/.test(note)));
  assert.equal([...all.values()].filter((component) => component.component === "Image").length, 12);
  assert.equal(Object.values(surface.messages[0].createSurface.dataModel).filter((value) => value === null).length, 1);
});

test("a data model media binding read by an expression is kept", () => {
  const inline = "data:image/png;base64,iVBORw0KGgo" + "A".repeat(7945);
  const keys = Array.from({ length: 7 }, (_, index) => `k${index}`);
  const dataModel = Object.fromEntries(keys.map((key) => [key, inline]));
  const bodies = keys.map((key, index) => ({ id: `i${index}`, component: "Image", url: { "@path": `/${key}` } }));
  const caption = { id: "caption", component: "Text", text: { "@call": "formatString", args: { value: "Logo: ${/k0}" } } };
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG, dataModel,
    components: [{ id: "root", component: "Column", children: [bodies[0].id, caption.id, ...bodies.slice(1).map(({ id }) => id)] },
      bodies[0], caption, ...bodies.slice(1)],
  } }] }, false);
  const all = components(validateMessages(translated.messages, { requireAction: false }));
  assert.ok(translated.notes.some((note) => /removed 1 oversized media binding stored in the data model\b/.test(note)));
  assert.equal(all.get(bodies[0].id).component, "Image");
  assert.equal(translated.messages[0].createSurface.dataModel.k0, inline);
});

const inlinePng = (length) => "data:image/png;base64,iVBORw0KGgo" + "A".repeat(length);
const boundKeys = Array.from({ length: 7 }, (_, index) => `k${index}`);
const boundImages = boundKeys.map((key) => ({ id: key, component: "Image", url: { "@path": `/${key}` } }));
const boundModel = () => Object.fromEntries(boundKeys.map((key) => [key, inlinePng(7945)]));
const column = (bodies) => ({ id: "root", component: "Column", children: bodies.map(({ id }) => id) });

test("only the largest media are given up, whether inline or bound, and text is kept", () => {
  const text = "word ".repeat(100);
  const bodies = [{ id: "note", component: "Text", text }, { id: "tiny", component: "Image", url: inlinePng(21) },
    { id: "icon", component: "Image", url: { "@path": "/icon" } }, ...boundImages];
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG, dataModel: { icon: inlinePng(21), ...boundModel(), k0: inlinePng(7001) }, components: [column(bodies), ...bodies],
  } }] }, false);
  const all = components(validateMessages(translated.messages, { requireAction: false }));
  assert.equal(all.get("note").text, text);
  assert.equal(all.get("tiny").component, "Image");
  assert.equal(all.get("icon").component, "Image");
  assert.equal(boundKeys.filter((key) => all.get(key).component === "Image").length, 6);
  assert.ok(translated.notes.every((note) => !/shortened|media component/.test(note)));
});

test("oversized media supplied by updateDataModel is dropped instead of rejected", () => {
  for (const update of [{ path: "/", value: { media: boundModel() } }, { path: "/media", value: boundModel() }]) {
    const bodies = boundImages.map((image) => ({ ...image, url: { "@path": `/media/${image.id}` } }));
    const translated = translateArguments({ messages: [
      { version: "1.0", createSurface: { surfaceId: "card", catalogId: CATALOG, components: [column(bodies), ...bodies] } },
      { version: "1.0", updateDataModel: { surfaceId: "card", ...update } },
    ] }, false);
    const all = components(validateMessages(translated.messages, { requireAction: false }));
    assert.equal(boundKeys.filter((key) => all.get(key).component === "Image").length, 6);
  }
});

test("a video with two dropped bindings is captioned once", () => {
  const videos = boundKeys.map((key) => ({ id: key, component: "Video",
    url: { "@path": `/${key}/url` }, posterUrl: { "@path": `/${key}/poster` } }));
  const dataModel = Object.fromEntries(boundKeys.map((key) => [key, { url: inlinePng(7001), poster: inlinePng(7945) }]));
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG, dataModel, components: [column(videos), ...videos],
  } }] }, false);
  const captions = translated.messages[0].createSurface.components.filter((component) => component.variant === "caption");
  assert.ok(captions.length);
  for (const caption of captions) assert.equal(caption.text, "Video removed to fit the 48 KiB card limit");
});

test("oversized inline media inside Block specs are replaced instead of rejected", () => {
  const image = "data:image/png;base64," + "A".repeat(7900);
  const blocks = Array.from({ length: 7 }, (_, index) => ({
    id: `gallery${index}`, component: "Block", spec: { type: "image-group", title: `Gallery ${index}`, items: [image] },
  }));
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG,
    components: [{ id: "root", component: "Column", children: blocks.map(({ id }) => id) }, ...blocks],
  } }] }, false);
  const all = components(validateMessages(translated.messages, { requireAction: false }));
  assert.equal([...all.values()].filter((component) => component.component === "Block").length, 6);
  assert.ok([...all.values()].some((component) => component.component === "Text" && component.variant === "caption"));
  assert.ok(translated.notes.some((note) => /replaced 1 oversized block/.test(note)));
});

test("Block media data URIs are not truncated when the card still fits", () => {
  const image = "data:image/png;base64," + "A".repeat(7900);
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG,
    components: [
      { id: "root", component: "Column", children: ["gallery"] },
      { id: "gallery", component: "Block", spec: { type: "image-group", items: [image] } },
    ],
  } }] }, false);
  const surface = validateMessages(translated.messages, { requireAction: false });
  assert.equal(components(surface).get("gallery").spec.items[0], image);
  assert.ok(!translated.notes?.some((note) => /truncated/.test(note)));
});

test("media read through a parent binding is kept, and a similar path name does not count", () => {
  const bodies = [...boundImages.map((image) => ({ ...image, url: { "@path": `/m/${image.id}` } })),
    { id: "parent", component: "Text", text: { "@call": "formatString", args: { value: "${length(value: ${/kept})}" } } },
    { id: "logo", component: "Image", url: { "@path": "/kept/logo" } },
    { id: "similar", component: "Text", text: { "@call": "formatString", args: { value: "${/m/k00}" } } }];
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG, dataModel: { m: boundModel(), kept: { logo: inlinePng(7945) } },
    components: [column(bodies), ...bodies],
  } }] }, false);
  const { dataModel } = translated.messages[0].createSurface;
  assert.equal(dataModel.kept.logo, inlinePng(7945));
  assert.equal(Object.values(dataModel.m).filter((value) => value === null).length, 2);
});

test("diagnostics keep distinct categories, count repeats and report how many were omitted", () => {
  const blocks = Array.from({ length: 16 }, (_, i) => ({ id: `b${i}`, component: "Block", spec: { type: "stat", label: "L", value: i, [`extra${i % 15}`]: true } }));
  const translated = translateArguments({ messages: [{ version: "1.0", createSurface: {
    surfaceId: "card", catalogId: CATALOG,
    components: [{ id: "root", component: "Column", children: blocks.map((block) => block.id) }, ...blocks],
  } }] }, false);
  assert.ok(translated.notes.some((note) => note.endsWith("ignored fields extra0 (x2)")));
  assert.ok(translated.notes.some((note) => /and 3 more distinct diagnostics omitted/.test(note)));
});
