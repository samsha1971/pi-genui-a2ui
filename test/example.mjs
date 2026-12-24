export const messages = [
  {
    version: "1.0",
    createSurface: { surfaceId: "main", catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json" },
  },
  {
    version: "1.0",
    updateComponents: {
      surfaceId: "main",
      components: [
        { id: "root", component: "Column", children: ["title", "name", "language", "agree", "submit"] },
        { id: "title", component: "Text", text: "Create a project", weight: 1 },
        { id: "name", component: "TextField", label: "Project name", value: { "@path": "/name" } },
        {
          id: "language", component: "ChoicePicker", label: "Language", variant: "mutuallyExclusive",
          options: [{ label: "TypeScript", value: "ts" }, { label: "Python", value: "py" }],
          value: { "@path": "/language" },
        },
        { id: "agree", component: "CheckBox", label: "Include tests", value: { "@path": "/tests" } },
        { id: "submit", component: "Button", child: "submitLabel", variant: "primary",
          action: { event: { name: "submit", context: { name: { "@path": "/name" }, language: { "@path": "/language" }, tests: { "@path": "/tests" } } } } },
        { id: "submitLabel", component: "Text", text: "Submit" },
      ],
    },
  },
  { version: "1.0", updateDataModel: { surfaceId: "main", path: "/", value: { name: "", language: [], tests: false } } },
];

export const action = {
  version: "1.0",
  action: {
    name: "submit", surfaceId: "main", sourceComponentId: "submit",
    timestamp: "2026-01-01T00:00:00.000Z",
    context: { name: "Example", language: ["ts"], tests: true },
  },
};

export const logicalCheckMessages = structuredClone(messages);
logicalCheckMessages[1].updateComponents.components[5].action.event.userMessage = { "@path": "/name" };
logicalCheckMessages[1].updateComponents.components[2]["@checks"] = [{
  condition: { "@call": "and", args: { values: [
    { "@call": "required", args: { value: { "@path": "/name" } } },
    { "@call": "or", args: { values: [
      { "@call": "length", args: { value: { "@path": "/name" }, min: 3 } },
      { "@call": "not", args: { value: { "@call": "regex", args: { value: { "@path": "/name" }, pattern: "^[a-z]+$" } } } },
    ] } },
  ] } },
  message: "Invalid combination",
}];

export const buttonCheckMessages = structuredClone(messages);
buttonCheckMessages[2].updateDataModel.value.allowed = true;
buttonCheckMessages[1].updateComponents.components[5]["@checks"] = [{
  condition: { "@call": "and", args: { values: [
    { "@call": "required", args: { value: { "@path": "/name" } } },
    { "@path": "/tests" },
    { "@path": "/allowed" },
  ] } },
  message: "Complete both fields",
}];

export const actionExpressionMessages = structuredClone(messages);
const expressionEvent = actionExpressionMessages[1].updateComponents.components[5].action.event;
expressionEvent.context.summary = { "@call": "formatString", args: { value: "Hello ${/name}" } };
expressionEvent.userMessage = { "@call": "formatString", args: { value: "Hello ${/name}" } };

export const dynamicIconMessages = [{
  version: "1.0",
  createSurface: {
    surfaceId: "icons",
    catalogId: messages[0].createSurface.catalogId,
    components: [
      { id: "root", component: "Column", children: ["literal", "dynamic", "bound", "text", "hidden"] },
      { id: "literal", component: "Icon", name: { svgPath: "M0 0 L12 12" } },
      { id: "dynamic", component: "Icon", name: { svgPath: { "@path": "/iconPath" } } },
      { id: "bound", component: "Icon", name: { "@path": "/iconName" } },
      { id: "text", component: "Text", text: "Logical visibility", "@accessibility": {
        hidden: { "@call": "and", args: { values: [{ "@path": "/hide" }, { "@call": "not", args: { value: false } }] } },
      } },
      { id: "hidden", component: "Text", text: "Hidden from assistive technology", "@accessibility": {
        hidden: { "@call": "and", args: { values: [
          { "@call": "required", args: { value: { "@path": "/email" } } },
          { "@call": "email", args: { value: { "@path": "/email" } } },
          { "@call": "regex", args: { value: { "@path": "/email" }, pattern: "^.+@.+$" } },
          { "@call": "length", args: { value: { "@path": "/email" }, min: 3 } },
          { "@call": "numeric", args: { value: { "@path": "/count" }, min: 1 } },
        ] } },
      } },
    ],
    dataModel: { iconPath: "M1 1 L10 10", iconName: "check", hide: false, email: "a@example.com", count: 2 },
  },
}];

export const modalMessages = [{
  version: "1.0",
  createSurface: {
    surfaceId: "modal", catalogId: messages[0].createSurface.catalogId,
    components: [
      { id: "root", component: "Modal", trigger: "open", content: "content", "@accessibility": { label: "Example dialog" } },
      { id: "open", component: "Button", child: "openText", action: { event: { name: "open" } } },
      { id: "openText", component: "Text", text: "Open dialog" },
      { id: "content", component: "Column", children: ["field", "submit"] },
      { id: "field", component: "TextField", label: "Dialog name", value: { "@path": "/name" },
        "@checks": [{ condition: { "@call": "required", args: { value: { "@path": "/name" } } }, message: "Dialog name is required" }] },
      { id: "submit", component: "Button", child: "submitText", action: { event: { name: "confirm", context: { name: { "@path": "/name" } } } } },
      { id: "submitText", component: "Text", text: "Confirm" },
    ],
    dataModel: { name: "Initial" },
  },
}];

export const modalDisplayMessages = structuredClone(modalMessages);
modalDisplayMessages[0].createSurface.components = [
  { id: "root", component: "Modal", trigger: "open", content: "content", "@accessibility": { label: "Information dialog" } },
  { id: "open", component: "Button", child: "openText", action: { event: { name: "open" } } },
  { id: "openText", component: "Text", text: "Open information" },
  { id: "content", component: "Text", text: "Information content" },
];

export const emptyContextMessages = [{
  version: "1.0",
  createSurface: {
    surfaceId: "empty", catalogId: messages[0].createSurface.catalogId,
    components: [
      { id: "root", component: "Button", child: "label", action: { event: { name: "confirm" } } },
      { id: "label", component: "Text", text: "Confirm" },
    ],
  },
}];

export const modalTextTriggerMessages = structuredClone(modalDisplayMessages);
modalTextTriggerMessages[0].createSurface.components[1] = { id: "open", component: "Text", text: "Open with keyboard" };
modalTextTriggerMessages[0].createSurface.components.splice(2, 1);

export const modalLongMessages = structuredClone(modalDisplayMessages);
modalLongMessages[0].createSurface.components[3].text = Array.from({ length: 60 }, (_, index) => `Line ${index + 1}`).join("\n\n");

export const displayMessages = [
  {
    version: "1.0",
    createSurface: { surfaceId: "info", catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json" },
  },
  {
    version: "1.0",
    updateComponents: {
      surfaceId: "info",
      components: [
        { id: "root", component: "Card", child: "tabs" },
        { id: "tabs", component: "Tabs", tabs: [{ title: "Overview", child: "overview" }, { title: "Details", child: "details" }] },
        { id: "overview", component: "List", children: ["heading", "separator", "icon", "image"] },
        { id: "heading", component: "Text", text: "Project overview" },
        { id: "separator", component: "Divider" },
        { id: "icon", component: "Icon", name: "check" },
        { id: "image", component: "Image", description: "Sample image", url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=" },
        { id: "details", component: "Text", text: "More details" },
      ],
    },
  },
];

export const templateMessages = [
  { version: "1.0", createSurface: { surfaceId: "items", catalogId: messages[0].createSurface.catalogId } },
  { version: "1.0", updateComponents: { surfaceId: "items", components: [
    { id: "root", component: "List", children: { componentId: "row", path: "/items" } },
    { id: "row", component: "Card", child: "content" },
    { id: "content", component: "Column", children: ["name", "summary", "index", "offsetIndex"] },
    { id: "name", component: "Text", text: { "@path": "name" } },
    { id: "summary", component: "Text", text: { "@call": "formatString", args: { value: "Count: ${count}" } } },
    { id: "index", component: "Text", text: { "@call": "formatNumber", args: { value: { "@call": "@index" } } } },
    { id: "offsetIndex", component: "Text", text: { "@call": "formatNumber", args: { value: { "@call": "@index", args: { offset: 10 } } } } },
  ] } },
  { version: "1.0", updateDataModel: { surfaceId: "items", path: "/", value: {
    items: [{ name: "Alpha", count: 2 }, { name: "Beta", count: 5 }],
  } } },
];

export const nestedTemplateMessages = [
  { version: "1.0", createSurface: { surfaceId: "groups", catalogId: messages[0].createSurface.catalogId } },
  { version: "1.0", updateComponents: { surfaceId: "groups", components: [
    { id: "root", component: "List", children: { componentId: "group", path: "/groups" } },
    { id: "group", component: "Column", children: ["groupName", "items"] },
    { id: "groupName", component: "Text", text: { "@path": "name" } },
    { id: "items", component: "List", children: { componentId: "item", path: "items" } },
    { id: "item", component: "Row", children: ["itemName", "itemIndex"] },
    { id: "itemName", component: "Text", text: { "@path": "name" } },
    { id: "itemIndex", component: "Text", text: { "@call": "formatNumber", args: { value: { "@call": "@index" } } } },
  ] } },
  { version: "1.0", updateDataModel: { surfaceId: "groups", path: "/", value: {
    groups: [{ name: "First group", items: [{ name: "Alpha" }, { name: "Beta" }] },
      { name: "Second group", items: [{ name: "Gamma" }] }],
  } } },
];

export const advancedMessages = structuredClone(messages);
advancedMessages[1].updateComponents.components[1].text = { "@call": "formatString", args: { value: "Hello ${/name}" } };
advancedMessages[1].updateComponents.components[2]["@checks"] = [
  { condition: { "@call": "required", args: { value: { "@path": "/name" } } }, message: "Enter a project name" },
  { condition: { "@call": "length", args: { value: { "@path": "/name" }, min: 3 } }, message: "Use at least three characters" },
];
advancedMessages[1].updateComponents.components[3].filterable = true;
advancedMessages[1].updateComponents.components[5]["@accessibility"] = {
  label: { "@path": "/submitLabel" }, description: "Create the project",
};
advancedMessages[1].updateComponents.components[0].children.splice(4, 0, "priority", "date");
advancedMessages[1].updateComponents.components.push(
  { id: "priority", component: "Slider", label: "Priority", min: 0, max: 10, steps: 10, value: { "@path": "/priority" } },
  { id: "date", component: "DateTimeInput", label: "Due date", enableDate: true, value: { "@path": "/date" }, min: { "@path": "/earliest" } },
);
Object.assign(advancedMessages[1].updateComponents.components[5].action.event.context, {
  priority: { "@path": "/priority" }, date: { "@path": "/date" },
});
Object.assign(advancedMessages[2].updateDataModel.value, { priority: 3, date: "", earliest: "2030-01-01", submitLabel: "Create project" });
advancedMessages[1].updateComponents.components[0].children.unshift("projectList");
advancedMessages[1].updateComponents.components.push(
  { id: "projectList", component: "List", children: { componentId: "projectItem", path: "/projects" } },
  { id: "projectItem", component: "Text", text: { "@path": "name" } },
);
advancedMessages[2].updateDataModel.value.projects = [{ name: "Existing project" }];
export const inlineAdvancedMessages = [{
  version: "1.0",
  createSurface: {
    ...advancedMessages[0].createSurface,
    components: advancedMessages[1].updateComponents.components,
    dataModel: advancedMessages[2].updateDataModel.value,
  },
}];

// Short silent PCM audio and a one-frame H.264 MP4, embedded for offline tests.
export const audioData = "data:audio/wav;base64,UklGRv////9XQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgATElTVBoAAABJTkZPSVNGVA0AAABMYXZmNjEuNy4xMDAAAGRhdGH/////gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";
export const videoData = "data:video/mp4;base64,AAAAJGZ0eXBpc29tAAACAGlzb21pc282aXNvMmF2YzFtcDQxAAAC5G1vb3YAAABsbXZoZAAAAAAAAAAAAAAAAAAAA+gAAAAAAAEAAAEAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAHndHJhawAAAFx0a2hkAAAAAwAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAQAAAAEAAAAAABg21kaWEAAAAgbWRoZAAAAAAAAAAAAAAAAAAAQAAAAAAAVcQAAAAAAC1oZGxyAAAAAAAAAAB2aWRlAAAAAAAAAAAAAAAAVmlkZW9IYW5kbGVyAAAAAS5taW5mAAAAFHZtaGQAAAABAAAAAAAAAAAAAAAkZGluZgAAABxkcmVmAAAAAAAAAAEAAAAMdXJsIAAAAAEAAADuc3RibAAAAKJzdHNkAAAAAAAAAAEAAACSYXZjMQAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAQABAASAAAAEgAAAAAAAAAARVMYXZjNjEuMTkuMTAxIGxpYngyNjQAAAAAAAAAAAAAABj//wAAACxhdmNDAULACv/hABVnQsAK2nsBEAAAAwAQAAADACjxImoBAARozg/IAAAAEHBhc3AAAAABAAAAAQAAABBzdHRzAAAAAAAAAAAAAAAQc3RzYwAAAAAAAAAAAAAAFHN0c3oAAAAAAAAAAAAAAAAAAAAQc3RjbwAAAAAAAAAAAAAAKG12ZXgAAAAgdHJleAAAAAAAAAABAAAAAQAAAAAAAAAAAAAAAAAAAGF1ZHRhAAAAWW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALGlsc3QAAAAkqXRvbwAAABxkYXRhAAAAAQAAAABMYXZmNjEuNy4xMDAAAABwbW9vZgAAABBtZmhkAAAAAAAAAAEAAABYdHJhZgAAACR0ZmhkAAAAOQAAAAEAAAAAAAADCAAAQAAAAAAOAQEAAAAAABR0ZmR0AQAAAAAAAAAAAAAAAAAAGHRydW4AAAAFAAAAAQAAAHgCAAAAAAAAFm1kYXQAAAAKZYiEOiYoAAkC4AAAAENtZnJhAAAAK3RmcmEBAAAAAAAAAQAAAAAAAAABAAAAAAAAAAAAAAAAAAADCAEBAQAAABBtZnJvAAAAAAAAAEM=";
export const mediaMessages = structuredClone(messages);
mediaMessages[1].updateComponents.components[0].children.splice(4, 0, "audio", "video");
mediaMessages[1].updateComponents.components.push(
  { id: "audio", component: "AudioPlayer", description: "Silent audio", url: audioData },
  { id: "video", component: "Video", url: videoData, posterUrl: displayMessages[1].updateComponents.components[6].url },
);
export const mediaDisplayMessages = structuredClone(mediaMessages);
mediaDisplayMessages[1].updateComponents.components = mediaDisplayMessages[1].updateComponents.components.filter(
  (component) => ["root", "audio", "video"].includes(component.id),
);
mediaDisplayMessages[1].updateComponents.components[0].children = ["audio", "video"];

export const dynamicMediaMessages = structuredClone(mediaDisplayMessages);
dynamicMediaMessages[1].updateComponents.components[0].children.push("boundImage");
dynamicMediaMessages[1].updateComponents.components.find((component) => component.id === "audio").url = { "@path": "/media/audio" };
Object.assign(dynamicMediaMessages[1].updateComponents.components.find((component) => component.id === "video"), {
  url: { "@path": "/media/video" }, posterUrl: { "@path": "/media/image" },
});
dynamicMediaMessages[1].updateComponents.components.push({
  id: "boundImage", component: "Image", description: "Bound image", url: { "@path": "/media/image" },
});
dynamicMediaMessages[2].updateDataModel.value.media = {
  image: displayMessages[1].updateComponents.components[6].url, audio: audioData, video: videoData,
};

displayMessages[1].updateComponents.components[2].children.push("formatted");
displayMessages[1].updateComponents.components.push(
  { id: "formatted", component: "Text", text: "A **bold** example with [a link](https://example.com) and ![alt text](https://example.com/a.png)." },
  { id: "greeting", component: "Text", text: { "@call": "formatString", args: { value: "Hello ${/name}" } } },
  { id: "number", component: "Text", text: { "@call": "formatNumber", args: { value: 1234.56, decimals: 2 } } },
  { id: "currency", component: "Text", text: { "@call": "formatCurrency", args: { value: 1234.56, currency: "USD" } } },
  { id: "dateText", component: "Text", text: { "@call": "formatDate", args: { value: "2025-03-09T07:05:00", format: "EEEE MMMM d yyyy HH:mm:ss" } } },
  { id: "plural", component: "Text", text: { "@call": "pluralize", args: { value: 2, one: "apple", other: "apples" } } },
  { id: "nestedFormat", component: "Text", text: { "@call": "formatString", args: {
    value: "Nested: ${formatNumber(value:1234.56, decimals:2)}",
  } } },
);
displayMessages[1].updateComponents.components[2].children.push("greeting", "number", "currency", "dateText", "plural", "nestedFormat");
displayMessages.push({ version: "1.0", updateDataModel: { surfaceId: "info", path: "/", value: { name: "Ada" } } });

// What a model might send: no messages envelope, nesting, a table and no submit button.
export const looseMessages = [{ type: "card", title: "Loose card", children: [
  { type: "table", columns: ["Tool", "Stars"], rows: [["pi", 5]] },
  { type: "select", label: "Pick one", options: ["Alpha", "Beta"] },
] }];

export const blockMessages = [
  { type: "table", title: "Scores", columns: ["Name", "Score"], rows: [["Beta", "9"], ["Alpha", "10"]] },
  { type: "chart", title: "Bars", data: [{ label: "Jan", value: 3 }, { label: "Feb", value: 8 }] },
  { type: "chart", kind: "donut", data: [{ label: "Share", value: 1 }] },
  { type: "chart", kind: "line", series: [{ label: "Trend", data: [{ label: "Q1", value: 1 }, { label: "Q2", value: 2 }] }] },
  { type: "grid", cols: 2, items: [{ type: "stat", label: "Revenue", value: "128", delta: "+12%", spark: [1, 3, 2] }, { type: "progress", label: "Goal", value: 72 }] },
  { type: "steps", current: 1, steps: [{ title: "Plan", desc: "done first" }, { title: "Build" }] },
  { type: "diff", diffs: [{ path: "a.ts", oldText: "before", newText: "after" }] },
  { type: "quiz", question: "1+1?", options: [{ label: "Two", correct: true }, { label: "Three" }] },
  { type: "accordion", items: [{ title: "More", items: [{ type: "callout", content: "Hidden note" }, { type: "json", value: { call: "regex", sample: "literal" } }] }] },
  { type: "chart", kind: "donut", series: [{ label: "First", data: [{ label: "Reported", value: 1 }] }, { label: "Second", data: [{ label: "Second amount", value: 100 }] }] },
  { type: "chart", data: [{ label: "Dup", value: 11 }, { label: "Dup", value: 22 }] },
  { type: "file-tree", items: [{ name: "src", children: [{ name: "main.ts" }] }] },
  { type: "svg", title: "Dot", code: "<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><script>parent.postMessage('x','*')</script><circle cx='10' cy='10' r='8'/></svg>" },
  { type: "mermaid", code: "graph TD; Start-->Stop" },
  { type: "timeline", items: [{ title: "Launch", time: "2030" }] },
  { type: "keyvalue", pairs: [{ key: "Owner", value: "<img src=x onerror=alert(1)>" }] },
];

// Block types the other scenarios do not draw yet, with missing and hostile fields.
export const blockEdgeMessages = [
  { type: "hero", label: "Release", value: "v1.4", delta: "-3%", title: "Now shipping", subtitle: "All regions", spark: [1, 2, 3] },
  { type: "badge", label: "Passed", tone: "success" },
  { type: "badge", label: "Verified", tone: "info", icon: "check" },
  { type: "progress", title: "Migration", value: 150, target: 80 },
  { type: "code", lang: "ts", code: "const answer = 42;" },
  { type: "compare", title: "Before and after", before: { label: "Before", src: "data:image/png;base64,iVBORw0KGgo" }, after: { label: "After", src: "https://example.com/a.png" } },
  { type: "carousel", title: "Slides", items: [{ type: "callout", content: "Slide one" }, "Slide two"] },
  { type: "image-group", title: "Gallery", items: [{ src: "data:image/png;base64,iVBORw0KGgo", alt: "Dot", caption: "A dot" }, { src: "https://example.com/y.png", alt: "Remote" }] },
  { type: "blocks", title: "Counts", rows: [{ label: "Row A", cells: [{ text: "12", sub: "ok", tone: "success" }, "plain"] }], caption: "Totals" },
  { type: "arrow", dir: "right", label: "then" },
  { type: "avatar", name: "Ada Lovelace", color: "#123456" },
  { type: "spacer" },
  { type: "link", label: "Documentation", href: "https://example.com/docs" },
  { type: "copy", label: "Snippet", text: "npm i pi-genui-a2ui" },
  { type: "popover", label: "More", content: "Hidden detail" },
  { type: "breadcrumb", items: [{ label: "Home" }, "Docs", { title: "API" }] },
  { type: "entity-card", name: "pi", description: "Agent", image: "data:image/png;base64,iVBORw0KGgo", imageAlt: "pi logo", metadata: [{ label: "Stars", value: 5 }], href: "https://example.com", sourceLabel: "Source" },
  { type: "x-post", author: { name: "Ada", handle: "@ada" }, timestamp: "2030-01-01", posts: [{ text: "Hello world", images: ["data:image/png;base64,iVBORw0KGgo", "https://example.com/z.png"] }] },
  { type: "linkedin-post", author: { name: "Ada", headline: "Engineer" }, text: "Posted", timestamp: "Today" },
  { type: "list", title: "Items", items: ["One", { title: "Two", desc: "Second" }] },
  { type: "json", title: "Data", value: { a: 1 } },
  { type: "timeline", title: "History", items: [{ title: "Launched", time: "2030" }] },
];
