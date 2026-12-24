import { MessageProcessor } from "@a2ui/web_core";
import { getValue } from "@a2ui/web_core/reactivity";
import { DataContext } from "@a2ui/web_core/resolution";
import { DataModel } from "@a2ui/web_core/state";
import { ActionMessageSchema } from "@a2ui/web_core/v1_0";
import { checkInput, parseInputChecks, type InputCheck } from "./checks.ts";
import { isAllowedFunction, safeCatalog, validateFormatString, validatePath, validateRegexPattern } from "./expressions.ts";
import { CATALOG, componentKeys, MAX_COMPONENTS } from "./translate.ts";
import { withoutBlockSpecs } from "./blocks.ts";

export { CATALOG };
const MAX_BYTES = 48 * 1024;
const MAX_TEMPLATES = 4;
const MAX_TEMPLATE_ITEMS = 32;
const MAX_EXPANDED_TEMPLATE_ITEMS = 128;
const inputComponents = ["TextField", "CheckBox", "ChoicePicker", "Slider", "DateTimeInput"];
type JsonObject = Record<string, unknown>;
type DateBound = { value: unknown; inputPath?: string };
type DateBounds = { min?: DateBound; max?: DateBound };
export type AllowedAction = { name: string; context: JsonObject; checks: InputCheck[]; userMessage?: string | { contextKey: string } | { expression: JsonObject } };
export type ValidatedSurface = {
  messages: unknown[];
  surfaceId: string;
  actions: Map<string, AllowedAction>;
  inputs: Map<string, JsonObject>;
  checks: Map<string, InputCheck[]>;
  staticValues: Map<string, unknown>;
  dateBounds: Map<string, DateBounds>;
};

export class ComponentValidationError extends Error {
  readonly component: JsonObject;

  constructor(error: Error, component: JsonObject) {
    super(error.message);
    this.component = component;
  }
}

function object(value: unknown, where: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${where} must be an object`);
  }
  return value as JsonObject;
}

function isFunctionCall(value: unknown): value is JsonObject {
  return !!value && typeof value === "object" && !Array.isArray(value) && "@call" in value;
}

function keys(value: JsonObject, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`${where}: unsupported property ${key}; allowed: ${allowed.join(", ")}`);
  }
}

function string(value: unknown, where: string): string {
  if (typeof value !== "string" || !value || value.length > 2000) throw new Error(`${where} must be a non-empty string of at most 2000 characters`);
  return value;
}

function pathsOverlap(left: string, right: string): boolean {
  const segments = (path: string) => path.split("/").filter(Boolean).map((part) => {
    return part.replace(/~1/g, "/").replace(/~0/g, "~");
  });
  const a = segments(left), b = segments(right);
  return a.slice(0, Math.min(a.length, b.length)).every((part, index) => part === b[index]);
}

function safeJson(value: unknown, depth = 0, userInput = false, allowFormatting = false, allowInterpolation = false, allowRelative = false, allowReservedAtKeys = false): void {
  if (depth > 24) throw new Error("JSON nesting exceeds 24 levels");
  if (typeof value === "string") {
    if (value.length > 8000 || (!userInput && value.includes("${") && !allowInterpolation)) throw new Error("Text is too long or contains an unsupported expression");
    if (allowInterpolation) validateFormatString(value, allowRelative);
    return;
  }
  if (value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return;
  if (Array.isArray(value)) {
    if (value.length > 128) throw new Error("Array exceeds 128 items");
    for (const item of value) safeJson(item, depth + 1, userInput, allowFormatting, false, allowRelative, allowReservedAtKeys);
    return;
  }
  const record = object(value, "JSON value");
  if (Object.keys(record).length > 128) throw new Error("Object exceeds 128 properties");
  if (!allowReservedAtKeys && Object.prototype.hasOwnProperty.call(record, "@call")) {
    if (!allowFormatting || typeof record["@call"] !== "string" || !isAllowedFunction(record["@call"])) {
      throw new Error("Unsupported A2UI function");
    }
    keys(record, ["@call", "args"], "function call");
    const args = record["@call"] === "@index" && record.args === undefined ? {} : object(record.args, "function arguments");
    if (record["@call"] === "regex") validateRegexPattern(args.pattern);
    if (Object.keys(args).length > 128) throw new Error("Object exceeds 128 properties");
    for (const [key, item] of Object.entries(args)) {
      if (["__proto__", "prototype", "constructor"].includes(key) || key.startsWith("@")) throw new Error(`Unsupported JSON property: ${key}`);
      safeJson(item, depth + 2, userInput, allowFormatting, record["@call"] === "formatString" && key === "value", allowRelative);
    }
    return;
  }
  for (const [key, item] of Object.entries(record)) {
    if (["__proto__", "prototype", "constructor"].includes(key) ||
        (!allowReservedAtKeys && key.startsWith("@") && key !== "@path" &&
          !(["@checks", "@accessibility"].includes(key) && allowFormatting && !userInput))) {
      throw new Error(`Unsupported JSON property: ${key}`);
    }
    if (!allowReservedAtKeys && key === "@path") validatePath(item, allowRelative);
    safeJson(item, depth + 1, userInput, allowFormatting, false, allowRelative, allowReservedAtKeys);
  }
}

function withoutDataModelValues(message: unknown): unknown {
  if (!message || typeof message !== "object") return message;
  const record = message as JsonObject;
  if ("createSurface" in record && record.createSurface && typeof record.createSurface === "object") {
    const createSurface = { ...(record.createSurface as JsonObject) };
    if ("dataModel" in createSurface) createSurface.dataModel = {};
    return { ...record, createSurface };
  }
  if ("updateDataModel" in record && record.updateDataModel && typeof record.updateDataModel === "object") {
    const updateDataModel = { ...(record.updateDataModel as JsonObject) };
    if ("value" in updateDataModel) updateDataModel.value = null;
    return { ...record, updateDataModel };
  }
  return record;
}

function withoutActionContextValues(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const record = value as JsonObject;
  if (!record.action || typeof record.action !== "object" || Array.isArray(record.action)) return record;
  const action = { ...(record.action as JsonObject) };
  if ("context" in action && action.context && typeof action.context === "object" && !Array.isArray(action.context)) {
    const context = action.context as JsonObject;
    action.context = Object.fromEntries(Object.keys(context).map((key) => [key, key === "@path" ? context[key] : null]));
  }
  return { ...record, action };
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

function validateMediaProperty(value: unknown, id: string, kind: "image" | "audio" | "video"): void {
  if (typeof value === "object" && value !== null) {
    binding(value, `${id}.${kind}`);
  } else if (kind === "image") {
    validateImage(value, id);
  } else {
    validateMedia(value, id, kind);
  }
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
    const min = typeof component.min === "object" ? undefined : dateTimeNumber(component.min, mode);
    const max = typeof component.max === "object" ? undefined : dateTimeNumber(component.max, mode);
    if ((component.min !== undefined && typeof component.min !== "object" && min === undefined) ||
        (component.max !== undefined && typeof component.max !== "object" && max === undefined) ||
        (min !== undefined && max !== undefined && min > max)) throw new Error(`${id}: invalid date/time bounds`);
    if (component.min !== undefined && typeof component.min === "object") binding(component.min, `${id}.min`);
    if (component.max !== undefined && typeof component.max === "object") binding(component.max, `${id}.max`);
  }
}

function dateBoundNumber(bound: DateBound | undefined, mode: "date" | "time" | "datetime", getInput: (path: string) => unknown): number | undefined {
  if (!bound) return undefined;
  const value = bound.inputPath ? getInput(bound.inputPath) : bound.value;
  if (value === undefined || value === null || value === "") return undefined;
  const result = dateTimeNumber(value, mode);
  if (result === undefined) throw new Error("Invalid date/time bounds");
  return result;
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
        validatePath(template.path, true);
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
    if (!insideTemplate && templates.has(id)) validatePath(templates.get(id)?.path);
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
  let expanded = 0;
  function visitItems(id: string, contextPath: string): void {
    const template = templates.get(id);
    if (template) {
      const path = DataModel.resolvePath(template.path, contextPath);
      for (const inputPath of inputs.keys()) {
        if (pathsOverlap(path, inputPath)) throw new Error(`Template ${path} cannot overlap an input binding`);
      }
      const items = getData(path);
      if (items === undefined) return;
      if (!Array.isArray(items) || items.length > MAX_TEMPLATE_ITEMS) {
        throw new Error(`Template ${path} must reference an array of at most ${MAX_TEMPLATE_ITEMS} items`);
      }
      expanded += items.length;
      if (expanded > MAX_EXPANDED_TEMPLATE_ITEMS) throw new Error(`Surface exceeds ${MAX_EXPANDED_TEMPLATE_ITEMS} expanded template items`);
      for (let index = 0; index < items.length; index++) {
        visitItems(template.componentId, DataModel.resolvePath(String(index), path));
      }
      return;
    }
    for (const child of children.get(id) ?? []) visitItems(child, contextPath);
  }
  visitItems("root", "/");
}

export function validateMessages(value: unknown, options?: { requireAction?: boolean }): ValidatedSurface {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) throw new Error("Provide 1 to 8 A2UI messages");
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_BYTES) throw new Error("A2UI messages exceed 48 KiB");
  safeJson(value.map(withoutBlockSpecs).map(withoutDataModelValues), 0, false, true, false, true);

  let surfaceId: string | undefined;
  const components = new Map<string, JsonObject>();
  const seenButtons = new Set<string>();
  function addComponents(rawComponents: unknown): void {
    if (!Array.isArray(rawComponents)) throw new Error("components must be an array");
    function validateComponent(component: JsonObject, id: string): void {
      const name = string(component.component, `${id}.component`);
      const allowed = componentKeys[name];
      if (!allowed) throw new Error(`Unsupported component: ${name}; allowed: ${Object.keys(componentKeys).join(", ")}`);
      if (name === "Slider" && ("minValue" in component || "maxValue" in component)) {
        throw new Error(`${id}: Slider uses min and max, not minValue or maxValue`);
      }
      if (name === "Text" && component.variant !== undefined &&
          component.variant !== "body" && component.variant !== "caption") {
        throw new Error(`${id}: Text variant must be body or caption`);
      }
      keys(component, ["id", "component", "weight", "@accessibility", ...(inputComponents.includes(name) || name === "Button" ? ["@checks"] : []), ...allowed], id);
      if (options?.requireAction === false && inputComponents.includes(name)) {
        throw new Error(`${id}: actions and form inputs are not supported on display-only surfaces`);
      }
      if (name === "Button") seenButtons.add(id);
      if (name === "Icon" && component.name && typeof component.name === "object" && "svgPath" in component.name) {
        keys(object(component.name, `${id}.name`), ["svgPath"], `${id}.name`);
      }
      if (name === "Block") object(component.spec, `${id}.spec`);
      if (name === "Image") validateMediaProperty(component.url, id, "image");
      if (name === "AudioPlayer") validateMediaProperty(component.url, id, "audio");
      if (name === "Video") {
        validateMediaProperty(component.url, id, "video");
        if (component.posterUrl !== undefined) validateMediaProperty(component.posterUrl, id, "image");
      }
      if (inputComponents.includes(name)) {
        const path = binding(component.value, `${id}.value`);
        validateInputDefinition(component, id);
        if (component["@checks"] !== undefined) parseInputChecks(component["@checks"], path);
      }
      if (name === "TextField" && component.variant === "obscured") throw new Error("Sensitive or obscured inputs are not supported");
      if (name === "Button") {
        if (component["@checks"] !== undefined) parseInputChecks(component["@checks"]);
        const action = object(component.action, `${id}.action`);
        keys(action, ["event"], `${id}.action`);
        const event = object(action.event, `${id}.action.event`);
        keys(event, ["name", "context", "userMessage"], `${id}.action.event`);
        string(event.name, `${id}.action.event.name`);
        if (event.context !== undefined) {
          const context = object(event.context, `${id}.action.event.context`);
          for (const value of Object.values(context)) {
            safeJson(value, 0, false, isFunctionCall(value));
          }
        }
        if (event.userMessage !== undefined && typeof event.userMessage !== "string") {
          if (isFunctionCall(event.userMessage)) safeJson(event.userMessage, 0, false, true);
          else binding(event.userMessage, `${id}.action.event.userMessage`);
        }
      }
    }
    for (const rawComponent of rawComponents) {
      const component = object(rawComponent, "component");
      const id = string(component.id, "component.id");
      try {
        validateComponent(component, id);
      } catch (error) {
        if (error instanceof Error) throw new ComponentValidationError(error, component);
        throw error;
      }
      components.set(id, component);
      if (components.size > MAX_COMPONENTS) throw new Error(`Surface exceeds ${MAX_COMPONENTS} components`);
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
      if (body.dataModel !== undefined) {
        object(body.dataModel, "createSurface.dataModel");
        safeJson(body.dataModel, 3, false, false, false, false, true);
      }
    } else {
      if (!surfaceId || body.surfaceId !== surfaceId) throw new Error(`${kind} must target the previously created surface`);
      if (kind === "updateDataModel") {
        keys(body, ["surfaceId", "path", "value"], kind);
        if (body.value !== undefined) safeJson(body.value, 3, false, false, false, false, true);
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
  const staticValues = new Map<string, unknown>();
  const dateBounds = new Map<string, DateBounds>();
  for (const [id, component] of components) {
    if (options?.requireAction === false &&
        ((component.component === "Button" && !triggerButtons.has(id)) || inputComponents.includes(String(component.component)))) {
      throw new Error(`${id}: actions and form inputs are not supported on display-only surfaces`);
    }
    if (component.component === "Button") {
      if (triggerButtons.has(id)) {
        if (component["@checks"] !== undefined) throw new Error("Modal trigger buttons cannot have checks");
        continue;
      }
      const event = object(object(component.action, "action").event, "event");
      const context = event.context === undefined ? {} : object(event.context, "event.context");
      let userMessage: AllowedAction["userMessage"];
      if (typeof event.userMessage === "string") {
        userMessage = event.userMessage;
      } else if (isFunctionCall(event.userMessage)) {
        userMessage = { expression: event.userMessage };
      } else if (event.userMessage !== undefined) {
        const path = binding(event.userMessage, "action.event.userMessage");
        const contextKeys = Object.entries(context).filter(([, value]) =>
          value && typeof value === "object" && !Array.isArray(value) &&
          "@path" in value && binding(value, "action context") === path).map(([key]) => key);
        if (contextKeys.length !== 1) throw new Error("Action userMessage binding must appear exactly once in context");
        userMessage = { contextKey: contextKeys[0] };
      }
      actions.set(id, {
        name: string(event.name, "event.name"),
        context,
        checks: component["@checks"] === undefined ? [] : parseInputChecks(component["@checks"]),
        userMessage,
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
  const inputChecks = [...checks.values()].flat();
  for (const action of actions.values()) {
    const paths = Object.values(action.context).flatMap((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value) || !("@path" in value)) return [];
      return [binding(value, "action context")];
    });
    if (typeof action.userMessage === "object" && "contextKey" in action.userMessage) {
      const path = binding(action.context[action.userMessage.contextKey], "action userMessage");
      if (!inputs.has(path) && [...inputs.keys()].some((inputPath) => pathsOverlap(path, inputPath))) {
        throw new Error(`Action userMessage path ${path} overlaps an input binding`);
      }
    }
    const checkedPaths = new Set([...inputChecks, ...action.checks].flatMap((check) => check.paths));
    for (const checkedPath of checkedPaths) {
      if (!inputs.has(checkedPath)) {
        if ([...inputs.keys()].some((inputPath) => pathsOverlap(checkedPath, inputPath))) {
          throw new Error(`Checked path ${checkedPath} overlaps an input binding`);
        }
        continue;
      }
      if (paths.filter((path) => path === checkedPath).length !== 1 ||
          paths.some((path) => path !== checkedPath && pathsOverlap(path, checkedPath))) {
        throw new Error(`Each action must include checked input ${checkedPath} exactly once without overlapping bindings`);
      }
    }
    const hasExpressions = Object.values(action.context).some(isFunctionCall) ||
      (typeof action.userMessage === "object" && "expression" in action.userMessage);
    if (hasExpressions) {
      for (const inputPath of inputs.keys()) {
        if (paths.filter((path) => path === inputPath).length !== 1 ||
            paths.some((path) => path !== inputPath && pathsOverlap(path, inputPath)) ||
            [...inputs.keys()].some((other) => other !== inputPath && pathsOverlap(other, inputPath))) {
          throw new Error(`Action expressions require each input ${inputPath} exactly once without overlapping bindings`);
        }
      }
    }
  }
  const processor = new MessageProcessor([safeCatalog]);
  try {
    const errors = processor.processMessagesWithErrors(value);
    if (errors.length) throw new Error(`Invalid A2UI: ${JSON.stringify(errors[0])}`);
    const model = processor.getSurfaces().get(surfaceId);
    if (!model) throw new Error("A2UI surface was not created");
    for (const check of [...inputChecks, ...[...actions.values()].flatMap((action) => action.checks)]) {
      for (const path of check.paths) {
        if (!inputs.has(path)) staticValues.set(path, model.dataModel.get(path));
      }
    }
    for (const action of actions.values()) {
      if (typeof action.userMessage === "object" && "contextKey" in action.userMessage) {
        const path = binding(action.context[action.userMessage.contextKey], "action userMessage");
        if (!inputs.has(path)) staticValues.set(path, model.dataModel.get(path));
      }
      for (const spec of Object.values(action.context)) {
        if (spec && typeof spec === "object" && !Array.isArray(spec) && "@path" in spec) {
          const path = binding(spec, "action context");
          if (!inputs.has(path)) staticValues.set(path, model.dataModel.get(path));
        }
      }
    }
    if ([...components.values()].some((component) =>
      ["Column", "Row", "List"].includes(String(component.component)) && !Array.isArray(component.children))) {
      validateTemplates(components, inputs, (path) => model.dataModel.get(path));
    }
    for (const [id, component] of components) {
      const properties: [unknown, "image" | "audio" | "video"][] = [];
      if (component.component === "Image") properties.push([component.url, "image"]);
      if (component.component === "AudioPlayer") properties.push([component.url, "audio"]);
      if (component.component === "Video") {
        properties.push([component.url, "video"]);
        if (component.posterUrl !== undefined) properties.push([component.posterUrl, "image"]);
      }
      for (const [definition, kind] of properties) {
        if (!definition || typeof definition !== "object") continue;
        const path = binding(definition, `${id}.${kind}`);
        if ([...inputs.keys()].some((inputPath) => pathsOverlap(path, inputPath))) {
          throw new Error(`Media binding ${path} cannot overlap an input binding`);
        }
        const resolved = model.dataModel.get(path);
        if (kind === "image") validateImage(resolved, id);
        else validateMedia(resolved, id, kind);
      }
    }
    for (const [path, input] of inputs) {
      if (input.component !== "DateTimeInput") continue;
      const bounds: DateBounds = {};
      for (const key of ["min", "max"] as const) {
        const definition = input[key];
        if (definition === undefined) continue;
        if (typeof definition !== "object" || definition === null) {
          bounds[key] = { value: definition };
          continue;
        }
        const boundPath = binding(definition, `DateTimeInput.${key}`);
        const overlapping = [...inputs.keys()].filter((inputPath) => pathsOverlap(boundPath, inputPath));
        if (overlapping.some((inputPath) => inputPath !== boundPath)) throw new Error(`Date/time bound ${boundPath} overlaps an input binding`);
        const initial = model.dataModel.get(boundPath);
        bounds[key] = { value: initial, inputPath: overlapping.length ? boundPath : undefined };
        if (overlapping.length) {
          for (const action of actions.values()) {
            const matches = Object.values(action.context).filter((item) =>
              item && typeof item === "object" && !Array.isArray(item) && "@path" in item &&
              binding(item, "action context") === boundPath);
            if (matches.length !== 1) throw new Error(`Each action must include date/time bound ${boundPath} exactly once`);
          }
        }
      }
      const mode = dateTimeMode(input);
      const getInitial = (inputPath: string): unknown => model.dataModel.get(inputPath);
      const min = dateBoundNumber(bounds.min, mode, getInitial);
      const max = dateBoundNumber(bounds.max, mode, getInitial);
      if (min !== undefined && max !== undefined && min > max) throw new Error("Invalid date/time bounds");
      dateBounds.set(path, bounds);
    }
    for (const action of actions.values()) {
      for (const value of Object.values(action.context)) {
        if (!value || typeof value !== "object" || Array.isArray(value) || !("@path" in value)) continue;
        const path = binding(value, "action context");
        const overlapping = [...inputs.keys()].filter((inputPath) => pathsOverlap(path, inputPath));
        if (overlapping.some((inputPath) => inputPath !== path)) {
          throw new Error(`Action context has overlapping bindings: ${path} overlaps an input binding`);
        }
      }
    }
  } finally {
    processor.dispose();
  }
  return { messages: value, surfaceId, actions, inputs, checks, staticValues, dateBounds };
}

export function validateAction(surface: ValidatedSurface, value: unknown): unknown {
  safeJson(withoutActionContextValues(value), 0, true);
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_BYTES) throw new Error("Action exceeds 48 KiB");
  const envelope = object(value, "action message");
  keys(envelope, ["version", "action"], "action message");
  keys(object(envelope.action, "action"), ["name", "surfaceId", "sourceComponentId", "timestamp", "context", "userMessage"], "action");
  const parsed = ActionMessageSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid A2UI action: ${parsed.error.message}`);
  const action = parsed.data.action;
  const expected = surface.actions.get(action.sourceComponentId);
  if (action.surfaceId !== surface.surfaceId || !expected || action.name !== expected.name) throw new Error("Action does not match an allowed button");
  if (action.metadata) throw new Error("Action metadata is not supported");
  if (Number.isNaN(Date.parse(action.timestamp))) throw new Error("Action timestamp is invalid");
  const expectedKeys = Object.keys(expected.context).sort();
  if (JSON.stringify(Object.keys(action.context).sort()) !== JSON.stringify(expectedKeys)) throw new Error("Action context keys do not match the button");
  const valuesByPath = new Map<string, { key: string; value: unknown }[]>();
  const keysByPath = new Map<string, string>();
  const assertConsistentPathValues = (path: string, entries: { key: string; value: unknown }[]): void => {
    const [first, ...rest] = entries;
    for (const entry of rest) {
      if (JSON.stringify(entry.value) !== JSON.stringify(first.value)) {
        throw new Error(`Action context has conflicting values for ${path}`);
      }
    }
  };
  for (const key of expectedKeys) {
    const spec = expected.context[key];
    const actual = action.context[key];
    safeJson(actual, 3, true, false, false, false, true);
    if (spec && typeof spec === "object" && !Array.isArray(spec) && "@path" in spec) {
      const path = binding(spec, `context.${key}`);
      const entries = valuesByPath.get(path) ?? [];
      entries.push({ key, value: actual });
      valuesByPath.set(path, entries);
      keysByPath.set(path, key);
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
    } else if (!isFunctionCall(spec) && JSON.stringify(spec) !== JSON.stringify(actual)) {
      throw new Error(`Action context value ${key} does not match its definition`);
    }
  }
  for (const [path, entries] of valuesByPath) {
    if (!surface.inputs.has(path) || entries.length < 2) continue;
    assertConsistentPathValues(path, entries);
  }
  const getCheckedValue = (path: string): unknown => {
    if (surface.staticValues.has(path)) return surface.staticValues.get(path);
    const entries = valuesByPath.get(path);
    if (!entries?.length) throw new Error(`Missing checked input ${path}`);
    return entries.at(-1)?.value;
  };
  for (const [path, bounds] of surface.dateBounds) {
    if (!valuesByPath.has(path)) continue;
    const input = surface.inputs.get(path);
    if (!input) throw new Error(`Missing date/time input ${path}`);
    const actual = getCheckedValue(path);
    const mode = dateTimeMode(input);
    const date = dateTimeNumber(actual, mode);
    const min = dateBoundNumber(bounds.min, mode, getCheckedValue);
    const max = dateBoundNumber(bounds.max, mode, getCheckedValue);
    if ((min !== undefined && max !== undefined && min > max) ||
        (actual !== "" && (date === undefined || (min !== undefined && date < min) || (max !== undefined && date > max)))) {
      throw new Error(`Invalid date/time value for ${keysByPath.get(path)}`);
    }
  }
  for (const [path, checks] of surface.checks) {
    for (const check of checks) {
      const error = checkInput(check, getCheckedValue);
      if (error !== undefined) throw new Error(`Invalid input for ${keysByPath.get(path)}: ${error}`);
    }
  }
  for (const check of expected.checks) {
    const error = checkInput(check, getCheckedValue);
    if (error !== undefined) throw new Error(`Invalid button check: ${error}`);
  }
  const expressions = Object.entries(expected.context).filter(([, spec]) => isFunctionCall(spec));
  const messageExpression = typeof expected.userMessage === "object" && "expression" in expected.userMessage
    ? expected.userMessage.expression : undefined;
  let resolvedMessage: unknown;
  if (expressions.length || messageExpression) {
    const processor = new MessageProcessor([safeCatalog]);
    try {
      const errors = processor.processMessagesWithErrors(surface.messages);
      if (errors.length) throw new Error(`Invalid A2UI: ${JSON.stringify(errors[0])}`);
      const model = processor.getSurfaces().get(surface.surfaceId);
      if (!model) throw new Error("A2UI surface was not created");
      for (const path of surface.inputs.keys()) model.dataModel.set(path, getCheckedValue(path));
      const failures: string[] = [];
      const subscription = model.onError.subscribe((error) => { failures.push(`${error.code}: ${error.message}`); });
      try {
        const context = new DataContext(model, "/");
        for (const [key, spec] of expressions) {
          const resolved = getValue(context.resolveSignal(spec));
          if (failures.length) throw new Error(`Action expression failed: ${failures[0]}`);
          if (JSON.stringify(resolved) !== JSON.stringify(action.context[key])) {
            throw new Error(`Action context value ${key} does not match its expression`);
          }
        }
        if (messageExpression) {
          resolvedMessage = getValue(context.resolveSignal(messageExpression));
          if (failures.length) throw new Error(`Action expression failed: ${failures[0]}`);
        }
      } finally {
        subscription.unsubscribe();
      }
    } finally {
      processor.dispose();
    }
  }
  let message: unknown = expected.userMessage;
  if (typeof expected.userMessage === "object") {
    if ("contextKey" in expected.userMessage) {
      const key = expected.userMessage.contextKey;
      const path = binding(expected.context[key], "action userMessage");
      message = surface.staticValues.has(path) ? surface.staticValues.get(path) : action.context[key];
      if (JSON.stringify(message) !== JSON.stringify(action.context[key])) {
        throw new Error("Action userMessage context does not match its definition");
      }
    } else {
      message = resolvedMessage;
    }
  }
  const expectedMessage = typeof message === "string" && message ? message : undefined;
  if (action.userMessage !== expectedMessage) throw new Error("Action userMessage does not match its definition");
  for (const [key, spec] of Object.entries(expected.context)) {
    if (spec && typeof spec === "object" && !Array.isArray(spec) && "@path" in spec) {
      const path = binding(spec, `context.${key}`);
      if (!surface.inputs.has(path) && surface.staticValues.has(path) &&
          JSON.stringify(surface.staticValues.get(path)) !== JSON.stringify(action.context[key])) {
        throw new Error(`Action context value ${key} does not match the immutable model`);
      }
    }
  }
  return parsed.data;
}
