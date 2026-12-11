import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { ActionMessageSchema } from "@a2ui/web_core/v1_0";

export const CATALOG = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const MAX_BYTES = 48 * 1024;
const MAX_COMPONENTS = 32;
const componentKeys: Record<string, readonly string[]> = {
  Column: ["children", "justify", "align"],
  Row: ["children", "justify", "align"],
  Text: ["text", "variant"],
  TextField: ["label", "value", "placeholder", "variant"],
  CheckBox: ["label", "value"],
  ChoicePicker: ["label", "value", "variant", "options", "displayStyle"],
  Button: ["child", "variant", "action"],
};

type JsonObject = Record<string, unknown>;
export type AllowedAction = { name: string; context: JsonObject };
export type ValidatedSurface = {
  messages: unknown[];
  surfaceId: string;
  actions: Map<string, AllowedAction>;
  inputs: Map<string, JsonObject>;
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

function safeJson(value: unknown, depth = 0, userInput = false): void {
  if (depth > 12) throw new Error("JSON nesting exceeds 12 levels");
  if (typeof value === "string") {
    if (value.length > 8000 || (!userInput && value.includes("${"))) throw new Error("Text is too long or contains an unsupported expression");
    return;
  }
  if (value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return;
  if (Array.isArray(value)) {
    if (value.length > 128) throw new Error("Array exceeds 128 items");
    for (const item of value) safeJson(item, depth + 1, userInput);
    return;
  }
  const record = object(value, "JSON value");
  if (Object.keys(record).length > 128) throw new Error("Object exceeds 128 properties");
  for (const [key, item] of Object.entries(record)) {
    if (["__proto__", "prototype", "constructor"].includes(key) || (key.startsWith("@") && key !== "@path")) {
      throw new Error(`Unsupported JSON property: ${key}`);
    }
    if (key === "@path") {
      if (typeof item !== "string" || !item.startsWith("/") || item.length > 256) {
        throw new Error("Bindings must use an absolute JSON pointer of at most 256 characters");
      }
      const segments = item.split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
      if (segments.some((part) => ["__proto__", "prototype", "constructor"].includes(part))) {
        throw new Error("Binding contains a forbidden path segment");
      }
    }
    safeJson(item, depth + 1, userInput);
  }
}

function binding(value: unknown, where: string): string {
  const ref = object(value, where);
  keys(ref, ["@path"], where);
  return string(ref["@path"], `${where}.@path`);
}

export function validateMessages(value: unknown): ValidatedSurface {
  if (!Array.isArray(value) || value.length < 2 || value.length > 8) throw new Error("Provide 2 to 8 A2UI messages");
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_BYTES) throw new Error("A2UI messages exceed 48 KiB");
  safeJson(value);

  let surfaceId: string | undefined;
  const components = new Map<string, JsonObject>();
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
      keys(body, ["surfaceId", "catalogId"], kind);
      if (surfaceId) throw new Error("Only one surface is supported");
      surfaceId = string(body.surfaceId, "surfaceId");
      if (body.catalogId !== CATALOG) throw new Error(`catalogId must be ${CATALOG}`);
    } else {
      if (!surfaceId || body.surfaceId !== surfaceId) throw new Error(`${kind} must target the previously created surface`);
      if (kind === "updateDataModel") {
        keys(body, ["surfaceId", "path", "value"], kind);
      } else {
        keys(body, ["surfaceId", "components"], kind);
        if (!Array.isArray(body.components)) throw new Error("components must be an array");
        for (const rawComponent of body.components) {
          const component = object(rawComponent, "component");
          const id = string(component.id, "component.id");
          const name = string(component.component, `${id}.component`);
          const allowed = componentKeys[name];
          if (!allowed) throw new Error(`Unsupported component: ${name}`);
          keys(component, ["id", "component", ...allowed], id);
          if ((name === "Column" || name === "Row") && !Array.isArray(component.children)) {
            throw new Error(`${id}: only fixed children arrays are supported`);
          }
          if (name === "TextField" || name === "CheckBox" || name === "ChoicePicker") {
            binding(component.value, `${id}.value`);
          }
          if (name === "TextField" && component.variant === "obscured") throw new Error("Sensitive or obscured inputs are not supported");
          if (name === "Button") {
            const action = object(component.action, `${id}.action`);
            keys(action, ["event"], `${id}.action`);
            const event = object(action.event, `${id}.action.event`);
            keys(event, ["name", "context"], `${id}.action.event`);
            string(event.name, `${id}.action.event.name`);
            object(event.context, `${id}.action.event.context`);
          }
          components.set(id, component);
          if (components.size > MAX_COMPONENTS) throw new Error("Surface exceeds 32 components");
        }
      }
    }
  }
  if (!surfaceId || !components.has("root")) throw new Error("A surface with a root component is required");

  const actions = new Map<string, AllowedAction>();
  const inputs = new Map<string, JsonObject>();
  for (const [id, component] of components) {
    if (component.component === "Button") {
      const event = object(object(component.action, "action").event, "event");
      actions.set(id, { name: string(event.name, "event.name"), context: object(event.context, "event.context") });
    } else if (["TextField", "CheckBox", "ChoicePicker"].includes(String(component.component))) {
      const path = binding(component.value, `${id}.value`);
      if (inputs.has(path)) throw new Error(`Multiple inputs cannot share ${path}`);
      inputs.set(path, component);
    }
  }
  if (!actions.size) throw new Error("At least one Button with an event action is required");
  const processor = new MessageProcessor([basicCatalog]);
  try {
    const errors = processor.processMessagesWithErrors(value);
    if (errors.length) throw new Error(`Invalid A2UI: ${JSON.stringify(errors[0])}`);
  } finally {
    processor.dispose();
  }
  return { messages: value, surfaceId, actions, inputs };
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
      if (input?.component === "TextField" && (typeof actual !== "string" || actual.length > 2000)) throw new Error(`Invalid text field value for ${key}`);
      if (input?.component === "CheckBox" && typeof actual !== "boolean") throw new Error(`Invalid checkbox value for ${key}`);
      if (input?.component === "ChoicePicker") {
        const options = Array.isArray(input.options) ? input.options.map((option) => object(option, "option").value) : [];
        if (!Array.isArray(actual) || actual.some((item) => typeof item !== "string" || !options.includes(item))
          || new Set(actual).size !== actual.length || (input.variant !== "multipleSelection" && actual.length > 1)) {
          throw new Error(`Invalid choice value for ${key}`);
        }
      }
    } else if (JSON.stringify(spec) !== JSON.stringify(actual)) {
      throw new Error(`Action context value ${key} does not match its definition`);
    }
  }
  return parsed.data;
}
