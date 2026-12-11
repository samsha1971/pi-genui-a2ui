import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { ActionMessageSchema } from "@a2ui/web_core/v1_0";
import { checkInput, parseInputChecks, type InputCheck } from "./checks.ts";

export const CATALOG = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const MAX_BYTES = 48 * 1024;
const MAX_COMPONENTS = 32;
const MAX_TEMPLATES = 4;
const MAX_TEMPLATE_ITEMS = 32;
const componentKeys: Record<string, readonly string[]> = {
  Column: ["children", "justify", "align"],
  Row: ["children", "justify", "align"],
  List: ["children", "direction", "align"],
  Card: ["child"],
  Tabs: ["tabs"],
  Modal: ["trigger", "content"],
  Divider: ["axis"],
  Icon: ["name"],
  Image: ["url", "description", "fit", "variant"],
  AudioPlayer: ["url", "description"],
  Video: ["url", "posterUrl"],
  Text: ["text", "variant"],
  TextField: ["label", "value", "placeholder", "variant"],
  CheckBox: ["label", "value"],
  ChoicePicker: ["label", "value", "variant", "options", "displayStyle", "filterable"],
  Slider: ["label", "value", "min", "max", "steps"],
  DateTimeInput: ["label", "value", "enableDate", "enableTime", "min", "max"],
  Button: ["child", "variant", "action"],
};
const inputComponents = ["TextField", "CheckBox", "ChoicePicker", "Slider", "DateTimeInput"];
const formattingFunctions = new Set(["formatString", "formatNumber", "formatCurrency", "formatDate", "pluralize"]);
const validationFunctions = new Set(["required", "regex", "length", "numeric", "email"]);

type JsonObject = Record<string, unknown>;
export type AllowedAction = { name: string; context: JsonObject };
export type ValidatedSurface = {
  messages: unknown[];
  surfaceId: string;
  actions: Map<string, AllowedAction>;
  inputs: Map<string, JsonObject>;
  checks: Map<string, InputCheck[]>;
};

function object(value: unknown, where: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${where} must be an object`);
  }
  return value as JsonObject;
}

function keys(value: JsonObject, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`${where}: unsupported property ${key}`);
  }
}

function string(value: unknown, where: string): string {
  if (typeof value !== "string" || !value || value.length > 2000) throw new Error(`${where} must be a non-empty string of at most 2000 characters`);
  return value;
}

function validatePath(value: unknown, allowRelative = false): void {
  if (typeof value !== "string" || !value || (!allowRelative && !value.startsWith("/")) || value.length > 256) {
    throw new Error(`Bindings must use ${allowRelative ? "a" : "an absolute"} JSON pointer of at most 256 characters`);
  }
  const segments = value.split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
  if (segments.some((part) => ["__proto__", "prototype", "constructor"].includes(part))) {
    throw new Error("Binding contains a forbidden path segment");
  }
}

function pathsOverlap(left: string, right: string): boolean {
  const segments = (path: string) => path.split("/").filter(Boolean).map((part) => {
    const decoded = part.replace(/~1/g, "/").replace(/~0/g, "~");
    return /^\d+$/.test(decoded) ? decoded.replace(/^0+(?=\d)/, "") : decoded;
  });
  const a = segments(left), b = segments(right);
  return a.slice(0, Math.min(a.length, b.length)).every((part, index) => part === b[index]);
}

function validateFormatString(value: string, allowRelative: boolean): void {
  let start = value.indexOf("${");
  while (start !== -1) {
    const end = value.indexOf("}", start + 2);
    if (end === -1) throw new Error("Invalid formatString interpolation");
    validatePath(value.slice(start + 2, end), allowRelative);
    start = value.indexOf("${", end + 1);
  }
}

function safeJson(value: unknown, depth = 0, userInput = false, allowFormatting = false, allowInterpolation = false, allowRelative = false, inChecks = false): void {
  if (depth > 12) throw new Error("JSON nesting exceeds 12 levels");
  if (typeof value === "string") {
    if (value.length > 8000 || (!userInput && value.includes("${") && !allowInterpolation)) throw new Error("Text is too long or contains an unsupported expression");
    if (allowInterpolation) validateFormatString(value, allowRelative);
    return;
  }
  if (value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return;
  if (Array.isArray(value)) {
    if (value.length > 128) throw new Error("Array exceeds 128 items");
    for (const item of value) safeJson(item, depth + 1, userInput, allowFormatting, false, allowRelative, inChecks);
    return;
  }
  const record = object(value, "JSON value");
  if (Object.keys(record).length > 128) throw new Error("Object exceeds 128 properties");
  if (Object.prototype.hasOwnProperty.call(record, "@call")) {
    if (!allowFormatting || typeof record["@call"] !== "string" ||
        !(formattingFunctions.has(record["@call"]) || (inChecks && validationFunctions.has(record["@call"])))) {
      throw new Error("Unsupported A2UI function");
    }
    keys(record, ["@call", "args"], "function call");
    const args = object(record.args, "function arguments");
    if (Object.keys(args).length > 128) throw new Error("Object exceeds 128 properties");
    for (const [key, item] of Object.entries(args)) {
      if (["__proto__", "prototype", "constructor"].includes(key) || key.startsWith("@")) throw new Error(`Unsupported JSON property: ${key}`);
      safeJson(item, depth + 2, userInput, allowFormatting, record["@call"] === "formatString" && key === "value", allowRelative, inChecks);
    }
    return;
  }
  for (const [key, item] of Object.entries(record)) {
    if (["__proto__", "prototype", "constructor"].includes(key) ||
        (key.startsWith("@") && key !== "@path" &&
          !(["@checks", "@accessibility"].includes(key) && allowFormatting && !userInput))) {
      throw new Error(`Unsupported JSON property: ${key}`);
    }
    if (key === "@path") validatePath(item, allowRelative);
    safeJson(item, depth + 1, userInput, allowFormatting, false, allowRelative, inChecks || key === "@checks");
  }
}

function binding(value: unknown, where: string): string {
  const ref = object(value, where);
  keys(ref, ["@path"], where);
  validatePath(ref["@path"]);
  return string(ref["@path"], `${where}.@path`);
}

function dateTimeMode(component: JsonObject): "date" | "time" | "datetime" {
  const time = component.enableTime === true;
  const date = component.enableDate === undefined ? !time : component.enableDate === true;
  if (!date && !time) throw new Error("DateTimeInput must enable date or time");
  if (date && time) return "datetime";
  return date ? "date" : "time";
}

function dateTimeNumber(value: unknown, mode: "date" | "time" | "datetime"): number | undefined {
  if (typeof value !== "string") return undefined;
  const datePattern = "(\\d{4})-(\\d{2})-(\\d{2})";
  const timePattern = "(\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d{1,3}))?)?";
  let pattern = datePattern;
  if (mode === "time") pattern = timePattern;
  if (mode === "datetime") pattern = `${datePattern}T${timePattern}`;
  const match = new RegExp(`^${pattern}$`).exec(value);
  if (!match) return undefined;
  let date = 0;
  let offset = 1;
  if (mode !== "time") {
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (!year || month < 1 || month > 12 || day < 1 || day > days[month - 1]) return undefined;
    date = (year * 10000 + month * 100 + day) * 86400000;
    offset = 4;
  }
  if (mode === "date") return date;
  const hours = Number(match[offset]), minutes = Number(match[offset + 1]), seconds = Number(match[offset + 2] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return undefined;
  const milliseconds = Number((match[offset + 3] ?? "").padEnd(3, "0"));
  return date + ((hours * 60 + minutes) * 60 + seconds) * 1000 + milliseconds;
}

function validateImage(value: unknown, id: string): void {
  if (typeof value !== "string") throw new Error(`${id}: Image requires a literal base64 data URI`);
  const match = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw new Error(`${id}: unsupported image data URI`);
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.toString("base64") !== match[2]) throw new Error(`${id}: invalid base64 image`);
  const header = bytes.subarray(0, 12);
  const valid = {
    png: header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    jpeg: header.subarray(0, 3).equals(Buffer.from([255, 216, 255])),
    gif: header.subarray(0, 6).equals(Buffer.from("GIF87a")) || header.subarray(0, 6).equals(Buffer.from("GIF89a")),
    webp: header.subarray(0, 4).equals(Buffer.from("RIFF")) && header.subarray(8, 12).equals(Buffer.from("WEBP")),
  };
  if (!valid[match[1] as keyof typeof valid]) throw new Error(`${id}: image does not match its declared format`);
}

function validateMedia(value: unknown, id: string, kind: "audio" | "video"): void {
  if (typeof value !== "string") throw new Error(`${id}: ${kind} requires a literal base64 data URI`);
  const match = /^data:(audio\/(?:wav|mpeg|ogg|webm|mp4)|video\/(?:webm|mp4));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || !match[1].startsWith(`${kind}/`)) throw new Error(`${id}: unsupported ${kind} data URI`);
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.toString("base64") !== match[2]) throw new Error(`${id}: invalid base64 ${kind}`);
  const prefix = (offset: number, text: string) => bytes.subarray(offset, offset + text.length).equals(Buffer.from(text));
  const webm = bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  const valid: Record<string, boolean> = {
    "audio/wav": prefix(0, "RIFF") && prefix(8, "WAVE"),
    "audio/mpeg": prefix(0, "ID3") || (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0),
    "audio/ogg": prefix(0, "OggS"),
    "audio/webm": webm,
    "video/webm": webm,
    "audio/mp4": prefix(4, "ftyp"),
    "video/mp4": prefix(4, "ftyp"),
  };
  if (!valid[match[1]]) throw new Error(`${id}: ${kind} does not match its declared format`);
}

function validateInputDefinition(component: JsonObject, id: string): void {
  if (component.component === "Slider") {
    const min = component.min === undefined ? 0 : component.min;
    const max = component.max;
    if (typeof min !== "number" || !Number.isFinite(min) || typeof max !== "number" || !Number.isFinite(max) || max <= min || !Number.isFinite(max - min)) {
      throw new Error(`${id}: invalid slider bounds`);
    }
    if (component.steps !== undefined && (!Number.isSafeInteger(component.steps) || (component.steps as number) < 1)) {
      throw new Error(`${id}: invalid slider steps`);
    }
  }
  if (component.component === "DateTimeInput") {
    if ((component.enableDate !== undefined && typeof component.enableDate !== "boolean") ||
        (component.enableTime !== undefined && typeof component.enableTime !== "boolean")) throw new Error(`${id}: invalid date/time mode`);
    const mode = dateTimeMode(component);
    const min = component.min === undefined ? undefined : dateTimeNumber(component.min, mode);
    const max = component.max === undefined ? undefined : dateTimeNumber(component.max, mode);
    if ((component.min !== undefined && min === undefined) || (component.max !== undefined && max === undefined) ||
        (min !== undefined && max !== undefined && min > max)) throw new Error(`${id}: invalid date/time bounds`);
  }
}

function modalTriggerButtons(components: Map<string, JsonObject>): Set<string> {
  const buttons = new Set<string>();
  const triggerNodes = new Set<string>();
  const allowed = new Set(["Text", "Icon", "Image", "Divider", "Row", "Column", "List", "Card", "Button"]);
  for (const [id, modal] of components) {
    if (modal.component !== "Modal") continue;
    const seen = new Set<string>();
    function visit(childId: string): void {
      if (seen.has(childId)) return;
      seen.add(childId);
      triggerNodes.add(childId);
      const child = components.get(childId);
      if (!child || !allowed.has(String(child.component))) {
        throw new Error(`${id}: modal trigger must contain only static components or buttons`);
      }
      if (child.component === "Button") buttons.add(childId);
      let refs: unknown[] = [];
      if (["Row", "Column", "List"].includes(String(child.component))) {
        if (!Array.isArray(child.children)) throw new Error(`${id}: modal triggers cannot contain templates`);
        refs = child.children;
      } else if (child.component === "Card" || child.component === "Button") {
        refs = [child.child];
      }
      for (const ref of refs) visit(string(ref, `${id} trigger child`));
    }
    visit(string(modal.trigger, `${id}.trigger`));
  }
  if (!triggerNodes.size) return buttons;
  const references = new Map<string, number>();
  for (const component of components.values()) {
    let refs: unknown[] = [];
    if (["Row", "Column", "List"].includes(String(component.component))) {
      refs = Array.isArray(component.children) ? component.children : [object(component.children, "children").componentId];
    } else if (component.component === "Card" || component.component === "Button") {
      refs = [component.child];
    } else if (component.component === "Modal") {
      refs = [component.trigger, component.content];
    } else if (component.component === "Tabs" && Array.isArray(component.tabs)) {
      refs = component.tabs.map((tab) => object(tab, "tab").child);
    }
    for (const ref of refs) {
      if (typeof ref === "string" && triggerNodes.has(ref)) references.set(ref, (references.get(ref) ?? 0) + 1);
    }
  }
  for (const [id, count] of references) {
    if (count > 1) throw new Error(`Modal trigger components cannot be reused: ${id}`);
  }
  return buttons;
}

function validateTemplates(
  components: Map<string, JsonObject>,
  inputs: Map<string, JsonObject>,
  getData: (path: string) => unknown,
): void {
  const templates = new Map<string, { componentId: string; path: string }>();
  const children = new Map<string, string[]>();
  const referenced = new Set<string>();
  for (const [id, component] of components) {
    let refs: unknown[] = [];
    if (["Column", "Row", "List"].includes(String(component.component))) {
      if (Array.isArray(component.children)) {
        refs = component.children;
      } else {
        const template = object(component.children, `${id}.children`);
        keys(template, ["componentId", "path"], `${id}.children`);
        const componentId = string(template.componentId, `${id}.children.componentId`);
        validatePath(template.path);
        const path = string(template.path, `${id}.children.path`);
        templates.set(id, { componentId, path });
        refs = [componentId];
      }
    } else if (component.component === "Card" || component.component === "Button") {
      refs = [component.child];
    } else if (component.component === "Modal") {
      refs = [component.trigger, component.content];
    } else if (component.component === "Tabs" && Array.isArray(component.tabs)) {
      refs = component.tabs.map((tab) => object(tab, `${id}.tab`).child);
    }
    const ids = refs.map((ref) => string(ref, `${id} child`));
    for (const child of ids) {
      if (referenced.has(child)) throw new Error(`Template surfaces cannot reuse component ${child}`);
      referenced.add(child);
    }
    children.set(id, ids);
  }
  if (!templates.size) return;
  if (templates.size > MAX_TEMPLATES) throw new Error(`Surface exceeds ${MAX_TEMPLATES} templates`);
  const visited = new Set<string>();
  const active = new Set<string>();
  function visit(id: string, insideTemplate: boolean): void {
    if (active.has(id)) throw new Error("Template surfaces cannot contain component cycles");
    if (visited.has(id)) return;
    const component = components.get(id);
    if (!component) throw new Error(`Unknown component: ${id}`);
    if (insideTemplate && templates.has(id)) throw new Error("Nested templates are not supported");
    if (insideTemplate && (component.component === "Button" || inputComponents.includes(String(component.component)))) {
      throw new Error("Template children cannot contain actions or form inputs");
    }
    active.add(id);
    for (const child of children.get(id) ?? []) visit(child, insideTemplate || templates.has(id));
    active.delete(id);
    visited.add(id);
  }
  visit("root", false);
  for (const id of components.keys()) visit(id, false);
  for (const { path } of templates.values()) {
    for (const inputPath of inputs.keys()) {
      if (pathsOverlap(path, inputPath)) {
        throw new Error(`Template ${path} cannot overlap an input binding`);
      }
    }
    const items = getData(path);
    if (items !== undefined && (!Array.isArray(items) || items.length > MAX_TEMPLATE_ITEMS)) {
      throw new Error(`Template ${path} must reference an array of at most ${MAX_TEMPLATE_ITEMS} items`);
    }
  }
}

export function validateMessages(value: unknown, options?: { requireAction?: boolean }): ValidatedSurface {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) throw new Error("Provide 1 to 8 A2UI messages");
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_BYTES) throw new Error("A2UI messages exceed 48 KiB");
  safeJson(value, 0, false, true, false, true);

  let surfaceId: string | undefined;
  const components = new Map<string, JsonObject>();
  const seenButtons = new Set<string>();
  function addComponents(rawComponents: unknown): void {
    if (!Array.isArray(rawComponents)) throw new Error("components must be an array");
    for (const rawComponent of rawComponents) {
      const component = object(rawComponent, "component");
      const id = string(component.id, "component.id");
      const name = string(component.component, `${id}.component`);
      const allowed = componentKeys[name];
      if (!allowed) throw new Error(`Unsupported component: ${name}`);
      if (name === "Slider" && ("minValue" in component || "maxValue" in component)) {
        throw new Error(`${id}: Slider uses min and max, not minValue or maxValue`);
      }
      if (name === "Text" && component.variant !== undefined &&
          component.variant !== "body" && component.variant !== "caption") {
        throw new Error(`${id}: Text variant must be body or caption`);
      }
      keys(component, ["id", "component", "weight", "@accessibility", ...(inputComponents.includes(name) ? ["@checks"] : []), ...allowed], id);
      if (options?.requireAction === false && inputComponents.includes(name)) {
        throw new Error(`${id}: actions and form inputs are not supported on display-only surfaces`);
      }
      if (name === "Button") seenButtons.add(id);
      if (name === "Icon" && typeof component.name !== "string") throw new Error(`${id}: only built-in icon names are supported`);
      if (name === "Image") validateImage(component.url, id);
      if (name === "AudioPlayer") validateMedia(component.url, id, "audio");
      if (name === "Video") {
        validateMedia(component.url, id, "video");
        if (component.posterUrl !== undefined) validateImage(component.posterUrl, id);
      }
      if (inputComponents.includes(name)) {
        const path = binding(component.value, `${id}.value`);
        validateInputDefinition(component, id);
        if (component["@checks"] !== undefined) parseInputChecks(component["@checks"], path);
      }
      if (name === "TextField" && component.variant === "obscured") throw new Error("Sensitive or obscured inputs are not supported");
      if (name === "Button") {
        const action = object(component.action, `${id}.action`);
        keys(action, ["event"], `${id}.action`);
        const event = object(action.event, `${id}.action.event`);
        keys(event, ["name", "context"], `${id}.action.event`);
        string(event.name, `${id}.action.event.name`);
        if (event.context !== undefined) {
          object(event.context, `${id}.action.event.context`);
          safeJson(event.context);
        }
      }
      components.set(id, component);
      if (components.size > MAX_COMPONENTS) throw new Error("Surface exceeds 32 components");
    }
  }
  for (const [index, raw] of value.entries()) {
    const message = object(raw, `messages[${index}]`);
    if (message.version !== "1.0") throw new Error("Only A2UI version 1.0 is supported");
    const operation = Object.keys(message).filter((key) => key !== "version");
    if (operation.length !== 1 || !["createSurface", "updateComponents", "updateDataModel"].includes(operation[0])) {
      throw new Error("Only createSurface, updateComponents and updateDataModel are supported");
    }
    const kind = operation[0];
    const body = object(message[kind], kind);
    if (kind === "createSurface") {
      keys(body, ["surfaceId", "catalogId", "components", "dataModel"], kind);
      if (surfaceId) throw new Error("Only one surface is supported");
      surfaceId = string(body.surfaceId, "surfaceId");
      if (body.catalogId !== CATALOG) throw new Error(`catalogId must be ${CATALOG}`);
      if (body.components !== undefined) addComponents(body.components);
      if (body.dataModel !== undefined) object(body.dataModel, "createSurface.dataModel");
    } else {
      if (!surfaceId || body.surfaceId !== surfaceId) throw new Error(`${kind} must target the previously created surface`);
      if (kind === "updateDataModel") {
        keys(body, ["surfaceId", "path", "value"], kind);
      } else {
        keys(body, ["surfaceId", "components"], kind);
        addComponents(body.components);
      }
    }
  }
  if (!surfaceId || !components.has("root")) throw new Error("A surface with a root component is required");

  const triggerButtons = modalTriggerButtons(components);
  if (options?.requireAction === false) {
    for (const id of seenButtons) {
      if (!triggerButtons.has(id) || components.get(id)?.component !== "Button") {
        throw new Error(`${id}: actions and form inputs are not supported on display-only surfaces`);
      }
    }
  }
  const actions = new Map<string, AllowedAction>();
  const inputs = new Map<string, JsonObject>();
  const checks = new Map<string, InputCheck[]>();
  for (const [id, component] of components) {
    if (options?.requireAction === false &&
        ((component.component === "Button" && !triggerButtons.has(id)) || inputComponents.includes(String(component.component)))) {
      throw new Error(`${id}: actions and form inputs are not supported on display-only surfaces`);
    }
    if (component.component === "Button") {
      if (triggerButtons.has(id)) continue;
      const event = object(object(component.action, "action").event, "event");
      actions.set(id, {
        name: string(event.name, "event.name"),
        context: event.context === undefined ? {} : object(event.context, "event.context"),
      });
    } else if (inputComponents.includes(String(component.component))) {
      const path = binding(component.value, `${id}.value`);
      if (inputs.has(path)) throw new Error(`Multiple inputs cannot share ${path}`);
      inputs.set(path, component);
      if (component["@checks"] !== undefined) {
        const rules = parseInputChecks(component["@checks"], path);
        if (rules.length) checks.set(path, rules);
      }
    }
  }
  if (options?.requireAction !== false && !actions.size) throw new Error("At least one Button with an event action is required");
  for (const action of actions.values()) {
    const paths = Object.values(action.context).flatMap((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value) || !("@path" in value)) return [];
      return [binding(value, "action context")];
    });
    for (const checkedPath of checks.keys()) {
      if (paths.filter((path) => path === checkedPath).length !== 1 ||
          paths.some((path) => path !== checkedPath && pathsOverlap(path, checkedPath))) {
        throw new Error(`Each action must include checked input ${checkedPath} exactly once without overlapping bindings`);
      }
    }
  }
  const processor = new MessageProcessor([basicCatalog]);
  try {
    const errors = processor.processMessagesWithErrors(value);
    if (errors.length) throw new Error(`Invalid A2UI: ${JSON.stringify(errors[0])}`);
    if ([...components.values()].some((component) =>
      ["Column", "Row", "List"].includes(String(component.component)) && !Array.isArray(component.children))) {
      const model = processor.getSurfaces().get(surfaceId);
      if (!model) throw new Error("A2UI surface was not created");
      validateTemplates(components, inputs, (path) => model.dataModel.get(path));
    }
  } finally {
    processor.dispose();
  }
  return { messages: value, surfaceId, actions, inputs, checks };
}

export function validateAction(surface: ValidatedSurface, value: unknown): unknown {
  safeJson(value, 0, true);
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_BYTES) throw new Error("Action exceeds 48 KiB");
  const envelope = object(value, "action message");
  keys(envelope, ["version", "action"], "action message");
  keys(object(envelope.action, "action"), ["name", "surfaceId", "sourceComponentId", "timestamp", "context"], "action");
  const parsed = ActionMessageSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid A2UI action: ${parsed.error.message}`);
  const action = parsed.data.action;
  const expected = surface.actions.get(action.sourceComponentId);
  if (action.surfaceId !== surface.surfaceId || !expected || action.name !== expected.name) throw new Error("Action does not match an allowed button");
  if (action.metadata || action.userMessage) throw new Error("Action metadata and userMessage are not supported");
  if (Number.isNaN(Date.parse(action.timestamp))) throw new Error("Action timestamp is invalid");
  const expectedKeys = Object.keys(expected.context).sort();
  if (JSON.stringify(Object.keys(action.context).sort()) !== JSON.stringify(expectedKeys)) throw new Error("Action context keys do not match the button");
  for (const key of expectedKeys) {
    const spec = expected.context[key];
    const actual = action.context[key];
    if (spec && typeof spec === "object" && !Array.isArray(spec) && "@path" in spec) {
      const path = binding(spec, `context.${key}`);
      const input = surface.inputs.get(path);
      if ([...surface.inputs].some(([inputPath, component]) =>
        ["Slider", "DateTimeInput"].includes(String(component.component)) &&
        path !== inputPath &&
        (inputPath.startsWith(`${path}/`) || path.startsWith(`${inputPath}/`) || path === "/" || inputPath === "/"))) {
        throw new Error(`Context binding overlaps an input for ${key}`);
      }
      if (input?.component === "TextField" && (typeof actual !== "string" || actual.length > 2000)) throw new Error(`Invalid text field value for ${key}`);
      if (input?.component === "CheckBox" && typeof actual !== "boolean") throw new Error(`Invalid checkbox value for ${key}`);
      if (input?.component === "ChoicePicker") {
        const options = Array.isArray(input.options) ? input.options.map((option) => object(option, "option").value) : [];
        if (!Array.isArray(actual) || actual.some((item) => typeof item !== "string" || !options.includes(item))
          || new Set(actual).size !== actual.length || (input.variant !== "multipleSelection" && actual.length > 1)) {
          throw new Error(`Invalid choice value for ${key}`);
        }
      }
      if (input?.component === "Slider") {
        const min = (input.min ?? 0) as number, max = input.max as number;
        if (typeof actual !== "number" || !Number.isFinite(actual) || actual < min || actual > max) {
          throw new Error(`Invalid slider value for ${key}`);
        }
        if (typeof input.steps === "number") {
          const position = ((actual - min) / (max - min)) * input.steps;
          const tolerance = Math.min(1e-5, 1e-7 + Number.EPSILON * input.steps * 8);
          if (Math.abs(position - Math.round(position)) > tolerance) {
            throw new Error(`Invalid slider value for ${key}`);
          }
        }
      }
      if (input?.component === "DateTimeInput") {
        const mode = dateTimeMode(input);
        const date = dateTimeNumber(actual, mode);
        const min = input.min === undefined ? undefined : dateTimeNumber(input.min, mode);
        const max = input.max === undefined ? undefined : dateTimeNumber(input.max, mode);
        if (actual !== "" && (date === undefined || (min !== undefined && date < min) || (max !== undefined && date > max))) {
          throw new Error(`Invalid date/time value for ${key}`);
        }
      }
      for (const check of surface.checks.get(path) ?? []) {
        const error = checkInput(check, actual);
        if (error !== undefined) throw new Error(`Invalid input for ${key}: ${error}`);
      }
    } else if (JSON.stringify(spec) !== JSON.stringify(actual)) {
      throw new Error(`Action context value ${key} does not match its definition`);
    }
  }
  return parsed.data;
}
