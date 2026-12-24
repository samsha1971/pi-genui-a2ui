// Translates chat text and loosely written A2UI into the strict messages that
// protocol.ts accepts. Shared by the extension and the browser card, so it must
// stay pure and free of Node imports. Valid input passes through unchanged.
import { ExpressionParser } from "@a2ui/web_core/expressions";
import { DataModel } from "@a2ui/web_core/state";
import { blockName, cut, prepareBlock } from "./blocks.ts";
import { parseInputChecks } from "./checks.ts";

export const CATALOG = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

export const componentKeys: Record<string, readonly string[]> = {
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
  Block: ["spec"],
};

const aliases: Record<string, string> = {
  col: "Column", vstack: "Column", stack: "Column", container: "Column", box: "Column", form: "Column", group: "Column", section: "Column",
  hstack: "Row", flex: "Row",
  panel: "Card", tab: "Tabs", dialog: "Modal", popup: "Modal",
  hr: "Divider", separator: "Divider",
  img: "Image", picture: "Image", audio: "AudioPlayer",
  label: "Text", paragraph: "Text", markdown: "Text",
  input: "TextField", textinput: "TextField", textarea: "TextField",
  switch: "CheckBox", toggle: "CheckBox",
  select: "ChoicePicker", dropdown: "ChoicePicker", radio: "ChoicePicker", radiogroup: "ChoicePicker", choices: "ChoicePicker", checkboxgroup: "ChoicePicker",
  range: "Slider", datepicker: "DateTimeInput", dateinput: "DateTimeInput", timepicker: "DateTimeInput",
  btn: "Button", submit: "Button", password: "TextField", editor: "TextField", segmentedcontrol: "ChoicePicker",
  heading: "Text", title: "Text", h1: "Text", h2: "Text", h3: "Text", h4: "Text", subtitle: "Text",
};
for (const name of Object.keys(componentKeys)) aliases[name.toLowerCase()] = name;

const inputNames = ["TextField", "CheckBox", "ChoicePicker", "Slider", "DateTimeInput"];
const MAX_TEXT = 8000;

type Obj = Record<string, unknown>;

const isObj = (value: unknown): value is Obj => !!value && typeof value === "object" && !Array.isArray(value);
const str = (value: unknown): string | undefined =>
  typeof value === "string" && value ? value : typeof value === "number" ? String(value) : undefined;
const buttonName = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() && value.length <= 2000 && !value.includes("${") ? value : undefined;
const pick = (source: Obj, ...names: string[]): unknown => {
  for (const name of names) if (source[name] !== undefined) return source[name];
  return undefined;
};

const pointer = (key: string): string => `/${key.replace(/~/g, "~0").replace(/\//g, "~1")}`;

const stripFence = (value: string) => value.trim().replace(/^```[\w-]*\s*\n/, "").replace(/\n?```$/, "").trim();

/**
 * Fixes the usual model mistakes without dropping content: unescaped quotes,
 * bad escapes, full-width or trailing commas and missing or wrong closers.
 */
function repairJson(body: string): string {
  // Collected as parts so each closer only looks back over trailing whitespace.
  const out: string[] = [];
  let quoted = false;
  const open: string[] = [];
  const dropTrailingComma = () => {
    let i = out.length - 1;
    while (i >= 0 && /^\s$/.test(out[i])) i--;
    if (out[i] === ",") out.splice(i, 1);
  };
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (quoted) {
      if (char === "\\") {
        const next = body[i + 1] ?? "";
        const valid = /["\\/bfnrt]/.test(next) || (next === "u" && /^[0-9a-fA-F]{4}/.test(body.slice(i + 2, i + 6)));
        out.push(valid ? char + next : "\\\\");
        if (valid) i++;
      } else if (char === '"') {
        // A real closing quote is followed by punctuation.
        if (/^\s*([,:}\]，：]|$)/.test(body.slice(i + 1))) {
          quoted = false;
          out.push(char);
        } else out.push('\\"');
      } else out.push(char === "\n" ? "\\n" : char === "\r" ? "\\r" : char === "\t" ? "\\t" : char);
    } else if (char === '"') {
      quoted = true;
      out.push(char);
    } else if (char === "{" || char === "[") {
      open.push(char === "{" ? "}" : "]");
      out.push(char);
    } else if (char === "}" || char === "]") {
      if (open.at(-1) === char) {
        dropTrailingComma();
        out.push(open.pop()!);
      }
    } else out.push(char === "，" ? "," : char === "：" ? ":" : char);
  }
  if (quoted) out.push('"');
  dropTrailingComma();
  return out.join("") + open.reverse().join("");
}

/** Parses JSON as models tend to write it: code fences, trailing commas and the errors above. */
export function parseLooseJson(value: string, notes?: string[]): unknown {
  const body = stripFence(value);
  if (!/^[[{]/.test(body)) return undefined;
  try {
    return JSON.parse(body);
  } catch {
    try {
      const repaired = JSON.parse(repairJson(body));
      notes?.push("repaired invalid JSON; check that the card shows the intended content");
      return repaired;
    } catch {
      return undefined;
    }
  }
}

/** Raw JSON source must never reach the user as card text. */
function requireJson(value: string, notes: string[]): unknown {
  const json = parseLooseJson(value, notes);
  if (json !== undefined) return json;
  const body = stripFence(value);
  if (!/^(\[\s*[{\["]|\{\s*")/.test(body)) return undefined;
  let reason = "";
  try {
    JSON.parse(body);
  } catch (error) {
    reason = (error as Error).message;
  }
  throw new Error(`messages is not valid JSON and could not be repaired: ${reason}. Resend it as an array of objects, or pass Markdown in text.`);
}

/** `${...}` in plain text is literal unless it points into the data model; Markdown is always literal. */
function textValue(value: string, literal = false): unknown {
  if (!value.includes("${")) return value;
  const escaped = value.replace(literal ? /\$\{/g : /\$\{(?!\/)/g, "\\${");
  return { "@call": "formatString", args: { value: escaped } };
}

/** Rewrites v0.8/v0.9 bindings, function calls and literals to 1.0 syntax. */
function modernize(value: unknown, depth = 0): unknown {
  if (depth > 24) return value;
  if (Array.isArray(value)) return value.map((item) => modernize(item, depth + 1));
  if (!isObj(value)) return value;
  const entries = Object.entries(value);
  if (entries.length === 1) {
    const [key, item] = entries[0];
    if (key === "path" && typeof item === "string") return { "@path": item };
    if (/^literal(String|Number|Boolean|Array)?$/.test(key)) return item;
  }
  return Object.fromEntries(entries.map(([key, item]) => [
    key === "call" && typeof item === "string" ? "@call" : key,
    modernize(item, depth + 1),
  ]));
}

const aliasKey = (name: string) => name.toLowerCase().replace(/[-_\s]/g, "");

/** A node written as `{type, ...}` or `{component: "Name", ...}`. */
const isNode = (value: unknown): boolean =>
  isObj(value) && (typeof value.component === "string" || typeof value.type === "string" || isObj(value.component));

const fenceMarker = /^ {0,3}(`{3,}|~{3,})/;
const closesFence = (line: string, fence: string, marker = fenceMarker.exec(line)?.[1]) =>
  !!marker?.startsWith(fence) && line.trim().slice(marker.length).trim() === "";

/** Splits one block by lines, closing and reopening a code fence around each part. */
function splitBlock(block: string, limit: number): string[] {
  let lines = block.split("\n");
  const marker = fenceMarker.exec(lines[0])?.[1];
  const fenced = !!marker && lines[0].length < limit / 2;
  const head = fenced ? `${lines[0]}\n` : "";
  const tail = fenced ? `\n${marker}` : "";
  if (fenced) lines = lines.slice(1, lines.length > 1 && closesFence(lines.at(-1)!, marker) ? -1 : undefined);
  const room = limit - head.length - tail.length;
  const parts: string[] = [];
  let current: string | undefined;
  for (let line of lines) {
    if (current !== undefined && current.length + line.length + 1 > room) {
      parts.push(current);
      current = undefined;
    }
    while (line.length > room) {
      const part = cut(line, room);
      parts.push(part);
      line = line.slice(part.length);
    }
    current = current === undefined ? line : `${current}\n${line}`;
  }
  if (current !== undefined) parts.push(current);
  return parts.map((part) => head + part + tail);
}

/** Splits long Markdown between paragraphs and code blocks where possible. */
function chunks(text: string, limit = MAX_TEXT): string[] {
  if (text.length <= limit) return [text];
  const blocks: string[] = [];
  let lines: string[] = [];
  let fence = "";
  const flush = () => {
    if (lines.length) blocks.push(lines.join("\n"));
    lines = [];
  };
  for (const line of text.split("\n")) {
    const marker = fenceMarker.exec(line)?.[1];
    if (!fence && (marker || !line.trim())) flush();
    if (fence || line.trim()) lines.push(line);
    if (marker && !fence) fence = marker;
    else if (fence && closesFence(line, fence, marker)) {
      fence = "";
      flush();
    }
  }
  flush();
  const out: string[] = [];
  for (const block of blocks) {
    const last = out.length - 1;
    if (last >= 0 && out[last].length + block.length + 2 <= limit) out[last] += `\n\n${block}`;
    else if (block.length <= limit) out.push(block);
    else out.push(...splitBlock(block, limit));
  }
  return out;
}

class Pool {
  readonly components = new Map<string, Obj>();
  readonly notes: string[] = [];
  readonly nativeButtons = new Set<Obj>();
  readonly unnamedButtons = new Map<Obj, boolean>();
  /** The current message declares version 1.0. */
  strict = false;
  private renamed = new Map<string, string>();
  private renamedIds = new Set<string>();
  private declared = new Set<string>();
  private counter = 0;

  /** Records every declared ID, including those of inline children. */
  declare(value: unknown, depth = 0): void {
    if (depth > 24 || !value || typeof value !== "object") return;
    if (!Array.isArray(value) && typeof (value as Obj).id === "string") this.declared.add((value as Obj).id as string);
    for (const item of Object.values(value)) this.declare(item, depth + 1);
  }

  private newId(prefix: string): string {
    let id: string;
    do id = `${prefix}${++this.counter}`;
    while (this.idTaken(id));
    return id;
  }

  private cleanId(id: string): string {
    const renamed = this.renamed.get(id);
    if (renamed !== undefined) return renamed;
    let clean = id.replace(/[^\p{L}\p{N}_]/gu, "_");
    if (/^\p{N}/u.test(clean)) clean = `c${clean}`;
    if (clean !== id) {
      clean = this.availableId(clean);
      this.renamed.set(id, clean);
      this.renamedIds.add(clean);
    }
    return clean;
  }

  isDeclared(id: string): boolean {
    return this.declared.has(id);
  }

  private idTaken(id: string): boolean {
    return this.declared.has(id) || this.components.has(id) || this.renamedIds.has(id);
  }

  availableId(preferred: string): string {
    let id = preferred;
    for (let suffix = 2; this.idTaken(id); suffix++) id = `${preferred}${suffix}`;
    return id;
  }

  private addText(value: string, out: Obj[]): string {
    const id = this.newId("text");
    this.put({ id, component: "Text", text: textValue(value) }, out);
    return id;
  }

  private block(spec: Obj, id: string, out: Obj[]): string {
    this.put({ id, component: "Block", spec: prepareBlock(spec, this.notes) }, out);
    return id;
  }

  private put(component: Obj, out: Obj[]): void {
    this.components.set(component.id as string, component);
    out.push(component);
  }

  /** A child slot may hold an ID, plain text or a whole inline component. */
  private ref(value: unknown, out: Obj[]): string | undefined {
    if (isObj(value)) return this.add(value, out);
    if (Array.isArray(value)) {
      if (value.length < 2) return value.length ? this.ref(value[0], out) : undefined;
      const id = this.newId("column");
      this.put({ id, component: "Column", children: value.map((item) => this.ref(item, out)).filter(Boolean) }, out);
      return id;
    }
    const text = str(value);
    if (text === undefined) return undefined;
    if (this.declared.has(text)) return text;
    return this.addText(text, out);
  }

  add(input: Obj, out: Obj[], fallbackId?: string): string | undefined {
    let raw = input;
    if (isObj(raw.component)) {
      const [name, props] = Object.entries(raw.component)[0] ?? [];
      raw = { ...raw, ...(isObj(props) ? props : {}), component: name };
    }
    let given = str(pick(raw, "component", "type")) ?? (raw.children || raw.items ? "Column" : "Text");
    const key = aliasKey(given);
    let name = Object.hasOwn(aliases, key) ? aliases[key] : undefined;
    const id = typeof raw.id === "string" && raw.id ? this.cleanId(raw.id) : fallbackId ?? this.newId((name ?? "item").toLowerCase());

    if (key === "grid") {
      const items = pick(raw, "items", "children");
      const cells = Array.isArray(items) ? items : [];
      const columns = Math.max(1, Math.min(6, Number(raw.cols ?? raw.columns) || 2));
      const rows: Obj[] = [];
      for (let at = 0; at < cells.length; at += columns) rows.push({ type: "row", children: cells.slice(at, at + columns) });
      return this.add({ type: "column", id, title: raw.title, children: rows }, out);
    }
    // Lists of plain strings or records hold literal content, not component IDs.
    const plainList = key === "list" && Array.isArray(raw.items) && !raw.items.some(isNode);
    if (plainList || (!name && blockName(given))) {
      const { component: _component, id: _id, weight: _weight, ...spec } = raw;
      return this.block({ ...spec, type: plainList ? "list" : given }, id, out);
    }
    if (!name) {
      if (Array.isArray(raw.children) || (Array.isArray(raw.items) && raw.items.some(isNode))) name = "Column";
      else {
        const { component: _component, id: _id, weight: _weight, ...spec } = raw;
        return this.block({ ...spec, type: given }, id, out);
      }
      given = name;
    }

    const node: Obj = { id, component: name };
    const props = Object.fromEntries(Object.entries(raw).map(([key, value]) =>
      // A 1.0 action may carry literal objects such as {"path": ...}, so leave it alone.
      [key, ["children", "tabs", "child", "trigger", "content", "spec"].includes(key) || (key === "action" && this.strict) ? value : modernize(value)]));
    if (typeof raw.weight === "number") node.weight = raw.weight;
    const accessibility = pick(props, "@accessibility", "accessibility");
    if (accessibility !== undefined) node["@accessibility"] = accessibility;
    const checks = pick(props, "@checks", "checks");
    if (checks !== undefined && (inputNames.includes(name) || name === "Button")) node["@checks"] = checks;
    for (const key of componentKeys[name]) if (props[key] !== undefined) node[key] = props[key];

    if (name === "Row" || name === "Column" || name === "List") {
      let children = [raw.children, raw.items, raw.child, raw.content]
        .find((child) => child != null && child !== "" && (!Array.isArray(child) || child.length));
      children ??= raw.text == null ? [] : { component: "Text", text: raw.text };
      if (isObj(children) && Array.isArray(children.explicitList)) children = children.explicitList;
      if (isObj(children) && isObj(children.template)) {
        children = { componentId: children.template.componentId, path: children.template.dataBinding };
      }
      if (isObj(children) && typeof children.componentId === "string") {
        node.children = { componentId: children.componentId, path: isObj(children.path) ? children.path["@path"] : children.path };
      } else {
        node.children = (Array.isArray(children) ? children : [children]).map((child) => this.ref(child, out)).filter(Boolean);
        const title = str(raw.title);
        if (title) node.children = [this.addText(`**${title}**`, out), ...node.children as string[]];
      }
    } else if (name === "Card") {
      let child = pick(raw, "child", "children", "content", "items", "text");
      const title = [raw.eyebrow, raw.title].map(str).filter(Boolean).join(" · ");
      if (title) child = [`**${title}**`, ...(Array.isArray(child) ? child : child === undefined ? [] : [child])];
      node.child = this.ref(child, out);
    } else if (name === "Tabs") {
      const tabs = pick(raw, "tabs", "tabItems", "items");
      node.tabs = (Array.isArray(tabs) ? tabs : []).filter(isObj).map((tab, index) => ({
        title: modernize(pick(tab, "title", "label") ?? `Tab ${index + 1}`),
        child: this.ref(pick(tab, "child", "content", "children", "items"), out),
      }));
    } else if (name === "Modal") {
      node.trigger = this.ref(pick(raw, "trigger", "entryPointChild"), out);
      node.content = this.ref(pick(raw, "content", "contentChild", "child"), out);
    } else if (name === "Button") {
      this.button(node, raw, props, out);
    } else if (name === "Text") {
      const parts = this.text(node, props, given);
      if (parts) {
        this.notes.push("split a long text into several parts");
        const type = given.toLowerCase() === "markdown" ? "markdown" : "text";
        return this.add({ type: "column", id, children: parts.map((text) => ({ type, text })) }, out);
      }
    } else if (inputNames.includes(name)) {
      this.input(node, props, given);
    } else if (name === "Image" || name === "AudioPlayer" || name === "Video") {
      const url = pick(props, "url", "src");
      // External and malformed media cannot load in the sandbox, so show its description instead.
      if (!isObj(url) && !/^data:(image|audio|video)\//.test(String(url))) {
        const text = str(pick(props, "description", "alt", "title")) ?? `[${name}]`;
        this.put({ id, component: "Text", text: textValue(text), variant: "caption" }, out);
        return id;
      }
      node.url = url;
    } else if (name === "Block") {
      node.spec = prepareBlock(isObj(raw.spec) ? raw.spec : {}, this.notes);
    } else if (name === "Icon" && node.name === undefined) {
      node.name = pick(props, "icon") ?? "info";
    }
    this.put(node, out);
    return id;
  }

  private button(node: Obj, raw: Obj, props: Obj, out: Obj[]): void {
    const label = str(pick(props, "label", "text", "title"));
    const child = pick(raw, "child", "children");
    node.child = this.ref(child ?? label ?? "OK", out);
    if (node.variant !== undefined && !["default", "primary", "borderless"].includes(node.variant as string)) delete node.variant;
    // Without an action the caption is the only way to tell which button was pressed.
    const caption = buttonName(label ?? (typeof child === "string" && !this.declared.has(child) ? child : undefined));
    if (props.action == null && !caption) this.unnamedButtons.set(node, child != null);
    let action = props.action ?? caption ?? "submit";
    if (typeof action === "string") action = { event: { name: action } };
    else if (isObj(action) && !("event" in action) && !("@call" in action) && !("functionCall" in action)) {
      const { name, context, userMessage } = action;
      action = { event: { name: name ?? "submit", ...(context === undefined ? {} : { context }), ...(userMessage === undefined ? {} : { userMessage }) } };
    }
    if (isObj(action) && isObj(action.event)) {
      if (this.strict && raw.component === "Button" && typeof action.event.name === "string" &&
          isObj(raw.action) && isObj(raw.action.event)) this.nativeButtons.add(node);
      const event: Obj = { ...action.event, name: str(action.event.name) ?? "submit" };
      if (Array.isArray(event.context)) {
        event.context = Object.fromEntries(event.context.filter(isObj).map((entry) => [String(entry.key), entry.value]));
      }
      action = { event };
    }
    node.action = action;
  }

  private text(node: Obj, props: Obj, given: string): string[] | undefined {
    let value = pick(props, "text", "content", "value", "label") ?? "";
    const variant = String(props.variant ?? given).toLowerCase();
    const heading = /^(?:h([1-6])|heading|title|header|subtitle|subheading)$/.exec(variant);
    if (typeof value === "number" || typeof value === "boolean") value = String(value);
    if (heading && typeof value === "string" && !value.startsWith("#")) {
      value = `${"#".repeat(Number(heading[1] ?? (variant.startsWith("sub") ? 3 : 2)))} ${value}`;
    }
    if (typeof value === "string") {
      // Escaping ${ adds characters, so long text is split with room to spare.
      const limit = value.includes("${") ? Math.floor(MAX_TEXT / 1.5) : MAX_TEXT;
      if (value.length > limit) return chunks(value, limit);
    }
    node.text = typeof value === "string" ? textValue(value, given.toLowerCase() === "markdown") : value;
    if (node.variant !== "body" && node.variant !== "caption") delete node.variant;
    return undefined;
  }

  private input(node: Obj, props: Obj, given: string): void {
    const name = node.component as string;
    const label = pick(props, "label", "title", "name", "text") ?? (name === "TextField" || name === "CheckBox" ? node.id : undefined);
    if (label !== undefined) node.label = label;
    const value = props.value;
    if (isObj(value) && typeof value["@path"] === "string") this.explicitInputPaths.add(value["@path"]);
    else {
      // Submitted values reach the model under these keys, so prefer a readable name.
      const key = (str(pick(props, "name", "key")) ?? str(label) ?? (node.id as string)).replace(/^@+/, "");
      this.unboundInputs.set(node, { key, value: value ?? pick(props, "defaultValue", "default", "checked", "selected") });
    }
    // Keep password fields recognisable so the validator still rejects them.
    const markers = [props.variant, props.inputType, props.type, given];
    if (markers.some((item) => /password|obscured|secret/i.test(String(item))) || props.secret === true || props.masked === true) node.variant = "obscured";
    if (name === "TextField") {
      if (given.toLowerCase() === "textarea" && node.variant === undefined) node.variant = "longText";
      if (node.variant !== undefined && !["shortText", "longText", "number", "obscured"].includes(node.variant as string)) delete node.variant;
    } else if (name === "ChoicePicker") {
      const options = pick(props, "options", "choices", "items");
      node.options = (Array.isArray(options) ? options : []).map((option) => {
        if (!isObj(option)) return { label: String(option), value: String(option) };
        const label = pick(option, "label", "text", "title", "name", "value", "id");
        const value = String(pick(option, "value", "id", "key") ?? label);
        const hint = [option.hint ?? option.desc ?? option.description, option.meta].map(str).filter(Boolean).join(" · ");
        return { label: hint ? `${String(label)} — ${hint}` : label, value };
      });
      if (str(props.prompt) && str(node.label) !== str(props.prompt)) {
        node.label = [str(props.title), str(props.prompt)].filter(Boolean).join(" · ");
      }
      const variant = String(node.variant ?? "");
      if (variant !== "mutuallyExclusive" && variant !== "multipleSelection" &&
          !(this.strict && given === "ChoicePicker" && node.variant === undefined && props.mode === undefined && props.multiple !== true)) {
        node.variant = /multi|checkbox/i.test(`${variant} ${given} ${str(props.mode) ?? ""}`) || props.multiple === true ? "multipleSelection" : "mutuallyExclusive";
      }
      if (node.displayStyle !== "checkbox" && node.displayStyle !== "chips") delete node.displayStyle;
    } else if (name === "Slider") {
      const min = pick(props, "min", "minValue"), max = pick(props, "max", "maxValue");
      if (min !== undefined) node.min = Number(min);
      node.max = Number(max ?? 100);
      if (Number(node.min ?? 0) > Number(node.max)) {
        [node.min, node.max] = [node.max, node.min];
        this.notes.push("swapped reversed slider bounds");
      }
      if (node.steps === undefined && Number(props.step) > 0) {
        node.steps = Math.max(1, Math.round((Number(node.max) - Number(node.min ?? 0)) / Number(props.step)));
      }
    } else if (name === "DateTimeInput") {
      if (/^time/i.test(given) && node.enableTime === undefined) node.enableTime = true;
    }
  }

  readonly initial = new Map<string, unknown>();
  private readonly explicitInputPaths = new Set<string>();
  private readonly unboundInputs = new Map<Obj, { key: string; value: unknown }>();

  bindInputs(): void {
    const taken = (path: string) => this.explicitInputPaths.has(path) || this.initial.has(path);
    for (const [node, { key, value }] of this.unboundInputs) {
      const id = node.id as string;
      let path = pointer(key || id);
      if (taken(path)) {
        path = pointer(id);
        for (let suffix = 2; taken(path); suffix++) path = pointer(`${id}_${suffix}`);
      }
      node.value = { "@path": path };
      this.initial.set(path, value);
    }
  }

  resolveRenames(components: Obj[]): void {
    if (!this.renamed.size) return;
    const fix = (value: unknown) => typeof value === "string" ? this.renamed.get(value) ?? value : value;
    for (const component of components) {
      if (Array.isArray(component.children)) component.children = component.children.map(fix);
      else if (isObj(component.children)) component.children = { ...component.children, componentId: fix(component.children.componentId) };
      for (const key of ["child", "trigger", "content"]) if (component[key] !== undefined) component[key] = fix(component[key]);
      if (Array.isArray(component.tabs)) component.tabs = component.tabs.map((tab) => isObj(tab) ? { ...tab, child: fix(tab.child) } : tab);
    }
  }
}

function childIds(component: Obj): string[] {
  const refs: unknown[] = [component.child, component.trigger, component.content];
  if (Array.isArray(component.children)) refs.push(...component.children);
  else if (isObj(component.children)) refs.push(component.children.componentId);
  if (Array.isArray(component.tabs)) refs.push(...component.tabs.map((tab) => isObj(tab) ? tab.child : undefined));
  return refs.filter((ref): ref is string => typeof ref === "string");
}

function segments(path: string): string[] {
  return path.split("/").slice(1).filter(Boolean).map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function initialValue(component: Obj, value: unknown): unknown {
  switch (component.component) {
    case "CheckBox": return value === true || value === "true";
    case "ChoicePicker": return (Array.isArray(value) ? value : value === undefined || value === null || value === "" ? [] : [value]).map(String);
    case "Slider": {
      const number = Number(value ?? component.min ?? 0);
      return Number.isFinite(number) ? number : Number(component.min ?? 0);
    }
    default: return value === undefined || value === null ? "" : String(value);
  }
}

/** Gives every input an initial value of the type the card and the action expect. */
function initializeInputs(pool: Pool, messages: Obj[]): void {
  const create = messages[0].createSurface as Obj;
  const updates = messages.map((message) => message.updateDataModel).filter(isObj);
  const models = new Map<Obj, DataModel>();
  const isRoot = (update: Obj) => update.path === undefined || update.path === "/" || update.path === "";
  for (const component of pool.components.values()) {
    if (!inputNames.includes(component.component as string) || !isObj(component.value)) continue;
    const path = component.value["@path"];
    if (typeof path !== "string" || !path.startsWith("/")) continue;
    const parts = segments(path);
    let owner = create;
    let key = "dataModel";
    let relative = parts;
    for (const update of updates) {
      const prefix = isRoot(update) ? [] : segments(String(update.path));
      if (!prefix.every((part, index) => parts[index] === part)) continue;
      owner = update;
      key = "value";
      relative = parts.slice(prefix.length);
    }
    if (!relative.length) {
      if (owner !== create) owner[key] = initialValue(component, owner[key] ?? pool.initial.get(path));
      continue;
    }
    let model = models.get(owner);
    if (!model) {
      model = new DataModel().set("/", owner[key]);
      models.set(owner, model);
    }
    const subpath = relative.map(pointer).join("");
    const current = model.get(subpath);
    const next = initialValue(component, current ?? pool.initial.get(path));
    if (JSON.stringify(current) === JSON.stringify(next)) continue;
    owner[key] = model.set(subpath, next).get("/");
  }
}

function completeActions(pool: Pool, add: (component: Obj) => void, interactive: boolean): Set<string> {
  const all = pool.components;
  const triggers = new Set<string>();
  const visit = (id: string) => {
    if (triggers.has(id)) return;
    triggers.add(id);
    const component = all.get(id);
    if (component) childIds(component).forEach(visit);
  };
  for (const component of all.values()) if (component.component === "Modal" && typeof component.trigger === "string") visit(component.trigger);
  const buttons = [...all.values()].filter((component) => component.component === "Button" && !triggers.has(component.id as string));

  if (!interactive) {
    if (buttons.length) pool.notes.push("showed submit buttons as static content on a display-only card");
    return new Set(buttons.map((button) => button.id as string));
  }

  const none = new Set<string>();
  const inputs = [...all.values()].filter((component) => inputNames.includes(component.component as string) && isObj(component.value));
  const paths = inputs.map((input) => (input.value as Obj)["@path"] as string);
  const contextFor = (list: string[], existing: Obj = {}) => {
    const used = new Set(Object.keys(existing));
    return Object.fromEntries(list.map((path) => {
      const parts = segments(path);
      const leaf = parts.at(-1) || "value";
      const base = used.has(leaf) ? parts.join("_") || leaf : leaf;
      let key = base;
      for (let suffix = 2; used.has(key); suffix++) key = `${base}_${suffix}`;
      used.add(key);
      return [key, { "@path": path }];
    }));
  };

  if (!buttons.length) {
    const root = all.get("root");
    if (!root) return none;
    const button = { id: pool.availableId("autoSubmit"), component: "Button", variant: "primary", child: pool.availableId("autoSubmitLabel"),
      action: { event: { name: "submit", context: contextFor(paths) } } };
    add(button);
    add({ id: button.child, component: "Text", text: "Submit" });
    if (root.component === "Column" && Array.isArray(root.children)) root.children = [...root.children, button.id];
    else {
      const contentId = pool.availableId("autoContent");
      root.id = contentId;
      all.set(contentId, root);
      add({ id: "root", component: "Column", children: [contentId, button.id] });
    }
    return none;
  }

  const checked = inputs.filter((input) => Array.isArray(input["@checks"]) && input["@checks"].length)
    .map((input) => (input.value as Obj)["@path"] as string);
  const hasDynamicBounds = inputs.some((input) => input.component === "DateTimeInput" &&
    [input.min, input.max].some((bound) => isObj(bound) && paths.includes(bound["@path"] as string)));
  const namesInput = (value: unknown): value is Obj & { path: string } =>
    isObj(value) && Object.keys(value).length === 1 && typeof value.path === "string" && paths.includes(value.path);
  for (const button of buttons) {
    const action = button.action;
    if (!isObj(action) || !isObj(action.event)) continue;
    let event = action.event;
    const hasAuthoredChild = pool.unnamedButtons.get(button);
    if (hasAuthoredChild !== undefined) {
      const text = hasAuthoredChild ? all.get(button.child as string)?.text : undefined;
      const name = buttonName(text) ?? (buttons.length > 1 ? button.id : undefined);
      if (name !== undefined) event = { ...event, name };
    }
    // A legacy userMessage binding is unambiguous. A context object alone can be literal in 1.0.
    if (namesInput(event.userMessage)) {
      const path = event.userMessage.path;
      event = { ...event, userMessage: { "@path": path } };
      const key = segments(path).at(-1) ?? "";
      if (isObj(event.context) && namesInput(event.context[key]) && event.context[key].path === path &&
          !Object.values(event.context).some((value) => isObj(value) && value["@path"] === path)) {
        event.context = { ...event.context, [key]: { "@path": path } };
      }
    }
    if (event !== action.event) button.action = { event };
    if (event.context === undefined && paths.length && (buttons.length === 1 || !pool.nativeButtons.has(button))) {
      if (pool.nativeButtons.has(button) && !checked.length && !hasDynamicBounds &&
          !isObj(event.userMessage) && (button["@checks"] === undefined ||
            !parseInputChecks(button["@checks"]).some((check) => check.paths.some((path) => paths.includes(path))))) continue;
      button.action = { event: { ...event, context: contextFor(paths) } };
      continue;
    }
    const context = isObj(event.context) ? event.context : {};
    const bound = new Set(Object.values(context).map((value) => isObj(value) ? value["@path"] : undefined));
    const missing = checked.filter((path) => !bound.has(path));
    if (missing.length) button.action = { event: { ...event, context: { ...context, ...contextFor(missing, context) } } };
  }
  return none;
}

function toMessages(list: unknown[], interactive: boolean, notes: string[]): unknown[] {
  const bodies = list.filter(isObj);
  const componentsOf = (message: Obj): unknown[] | undefined => {
    const body = message.createSurface ?? message.updateComponents ?? message.surfaceUpdate ?? message;
    return isObj(body) && Array.isArray(body.components) ? body.components : undefined;
  };
  const isComponent = (item: Obj) => isNode(item) || Array.isArray(item.children) || Array.isArray(item.items);
  const pool = new Pool();
  for (const message of bodies) pool.declare(componentsOf(message) ?? message);

  let surfaceId: string | undefined;
  for (const message of bodies) {
    const body = message.createSurface ?? message.updateComponents ?? message.updateDataModel ?? message.surfaceUpdate ?? message.beginRendering;
    const target = isObj(body) ? str(body.surfaceId) : str(message.surfaceId);
    if (target === undefined) continue;
    if (surfaceId !== undefined && target !== surfaceId) throw new Error(`Only one A2UI surface is supported: ${surfaceId} and ${target}`);
    surfaceId = target;
  }
  surfaceId ??= "main";

  const messages: Obj[] = [];
  const loose: Obj[] = [];
  let looseData: Obj | undefined;
  let create: Obj | undefined;
  const convert = (components: unknown[], out: Obj[], topLevel: boolean) => {
    components.forEach((component, index) => {
      if (isObj(component)) pool.add(component, out, topLevel && index === 0 && components.length === 1 ? "root" : undefined);
    });
  };

  for (const message of bodies) {
    pool.strict = message.version === "1.0";
    if (isObj(message.createSurface)) {
      if (create) throw new Error("Only one createSurface message is supported");
      const body = message.createSurface;
      const next: Obj = { surfaceId, catalogId: CATALOG };
      if (Array.isArray(body.components)) {
        next.components = [];
        convert(body.components, next.components as Obj[], true);
      }
      const data = pick(body, "dataModel", "data");
      if (data !== undefined) next.dataModel = structuredClone(data);
      create = { version: "1.0", createSurface: next };
      messages.unshift(create);
    } else if (isObj(message.updateComponents) || isObj(message.surfaceUpdate)) {
      const components: Obj[] = [];
      convert(componentsOf(message) ?? [], components, false);
      messages.push({ version: "1.0", updateComponents: { surfaceId, components } });
    } else if (isObj(message.updateDataModel)) {
      const { path, value } = message.updateDataModel;
      messages.push({ version: "1.0", updateDataModel: {
        surfaceId, ...(path === undefined ? {} : { path }), ...(value === undefined ? {} : { value: structuredClone(value) }),
      } });
    } else if (Array.isArray(message.components)) {
      convert(message.components, loose, true);
      if (isObj(message.dataModel ?? message.data)) looseData = structuredClone(message.dataModel ?? message.data) as Obj;
    } else if (isComponent(message)) {
      pool.add(message, loose);
    } else if (!message.beginRendering || pool.strict) {
      messages.push(message);
    }
  }
  if (!create) {
    const components = loose.splice(0);
    create = { version: "1.0", createSurface: { surfaceId, catalogId: CATALOG, ...(components.length ? { components } : {}), ...(looseData ? { dataModel: looseData } : {}) } };
    messages.unshift(create);
  }
  if (loose.length) messages.push({ version: "1.0", updateComponents: { surfaceId, components: loose } });
  pool.resolveRenames(messages.flatMap((message) => componentsOf(message) ?? []).filter(isObj));

  const extra: Obj[] = [];
  const add = (component: Obj) => {
    pool.components.set(component.id as string, component);
    extra.push(component);
  };
  if (pool.components.size && !pool.components.has("root")) {
    const referenced = new Set([...pool.components.values()].flatMap(childIds));
    const top = [...pool.components.keys()].filter((id) => !referenced.has(id));
    add({ id: "root", component: "Column", children: top });
  }
  for (const component of [...pool.components.values()]) {
    if (Array.isArray(component.children)) {
      // An entry that names no component is literal text; drop only declared ones that became empty.
      for (const child of component.children as string[]) {
        if (!pool.components.has(child) && !pool.isDeclared(child)) add({ id: child, component: "Text", text: textValue(child) });
      }
      component.children = component.children.filter((child) => pool.components.has(child as string));
    }
    // A single slot that names no component holds its literal text.
    const slots = [component.child, component.trigger, component.content,
      ...(Array.isArray(component.tabs) ? component.tabs.map((tab) => isObj(tab) ? tab.child : undefined) : [])];
    for (const slot of slots) {
      if (typeof slot === "string" && !pool.components.has(slot)) add({ id: slot, component: "Text", text: textValue(slot) });
    }
  }
  pool.bindInputs();
  const staticButtons = completeActions(pool, add, interactive);

  if (staticButtons.size) {
    for (const message of messages) {
      const body = (message.createSurface ?? message.updateComponents) as Obj | undefined;
      if (!Array.isArray(body?.components)) continue;
      body.components = (body.components as Obj[]).map((component) => {
        if (component.component !== "Button" || !staticButtons.has(component.id as string)) return component;
        const { action: _action, child, variant: _variant, "@checks": _checks, ...layout } = component;
        return { ...layout, component: "Column", children: [child] };
      });
    }
  }
  if (extra.length) {
    const body = create.createSurface as Obj;
    const later = [...messages].reverse().find((message) => isObj(message.updateComponents))?.updateComponents as Obj | undefined;
    const target = later ?? body;
    target.components = [...(Array.isArray(target.components) ? target.components : []), ...extra];
  }
  initializeInputs(pool, messages);
  if (!interactive) mergeTexts(messages, pool.notes);
  notes.push(...pool.notes);
  return messages;
}

export const MAX_COMPONENTS = 96;
const MAX_MESSAGE_BYTES = 48 * 1024;

/** Over the component limit, joins neighbouring plain texts instead of failing the card. */
function mergeTexts(messages: Obj[], notes: string[]): void {
  const bodies = messages.map((message) => (message.createSurface ?? message.updateComponents) as Obj | undefined)
    .filter((body): body is Obj => !!body && Array.isArray(body.components));
  const components = bodies.flatMap((body) => body.components as Obj[]);
  const all = new Map(components.map((component) => [component.id as string, component]));
  if (all.size <= MAX_COMPONENTS) return;
  const counts = (ids: string[]) => {
    const result = new Map<string, number>();
    for (const id of ids) result.set(id, (result.get(id) ?? 0) + 1);
    return result;
  };
  const definitions = counts(components.map((component) => component.id as string));
  const references = counts(components.flatMap(childIds));
  const plain = (component: Obj | undefined) => component?.component === "Text" &&
    typeof component.text === "string" && component.variant === undefined && component.weight === undefined &&
    component["@accessibility"] === undefined && component.id !== "root" &&
    definitions.get(component.id as string) === 1 && references.get(component.id as string) === 1;
  const removed = new Set<string>();
  for (const component of all.values()) {
    if (!Array.isArray(component.children)) continue;
    const children: string[] = [];
    for (const child of component.children as string[]) {
      const previous = all.get(children.at(-1) ?? ""), next = all.get(child);
      if (all.size - removed.size > MAX_COMPONENTS && plain(previous) && plain(next) &&
          (previous!.text as string).length + (next!.text as string).length + 2 <= MAX_TEXT) {
        previous!.text = `${previous!.text}\n\n${next!.text}`;
        removed.add(child);
      } else children.push(child);
    }
    component.children = children;
  }
  if (removed.size) notes.push(`merged ${removed.size} adjacent text components to fit the 96-component card limit`);
  for (const body of bodies) body.components = (body.components as Obj[]).filter((component) => !removed.has(component.id as string));
}

/** Every place a media binding reads inline bytes from: the initial data model and later updates. */
function modelHolders(messages: Obj[], path: string): { node: Obj; key: string }[] {
  const isContainer = (value: unknown): value is Obj => !!value && typeof value === "object";
  const holders: { node: Obj; key: string }[] = [];
  for (const message of messages) {
    const update = message.updateDataModel as Obj | undefined;
    const root = (str(update?.path) ?? "").replace(/\/$/, "");
    if (path !== root && !path.startsWith(`${root}/`)) continue;
    const parts = path.slice(root.length).split("/").slice(1).map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
    const keys = [update ? "value" : "dataModel", ...parts];
    const key = keys.pop()!;
    let node: unknown = update ?? message.createSurface;
    for (const part of keys) node = isContainer(node) && Object.hasOwn(node, part) ? node[part] : undefined;
    if (!isContainer(node) || !Object.hasOwn(node, key)) continue;
    const value = node[key];
    if (typeof value === "string" && value.startsWith("data:")) holders.push({ node, key });
  }
  return holders;
}

/** The data-model paths that components read, apart from the media slots themselves. */
function readPaths(components: Obj[]): string[] {
  const parser = new ExpressionParser();
  const paths: string[] = [];
  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      if (!value.includes("${")) return;
      try {
        for (const part of parser.parse(value)) if (typeof part !== "string") visit(part);
      } catch {
        // Validation reports the malformed expression.
      }
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (isObj(value)) {
      for (const [key, entry] of Object.entries(value)) {
        // "path" covers parsed expressions and list templates.
        if ((key === "@path" || key === "path") && typeof entry === "string") paths.push(entry);
        else visit(entry);
      }
    }
  };
  for (const item of components) {
    const media = ["Image", "AudioPlayer", "Video"].includes(item.component as string);
    visit(Object.fromEntries(Object.entries(item).filter(([key]) => !(media && (key === "url" || key === "posterUrl")))));
  }
  return paths;
}

/**
 * Shortens long display content, a little more on each pass, until the card fits the message limit.
 * Only content is touched: bindings, component references and IDs stay intact.
 */
function fitSize(messages: unknown[], notes: string[]): void {
  const size = (list: unknown[] = messages) => new TextEncoder().encode(JSON.stringify(list)).length;
  if (size() <= MAX_MESSAGE_BYTES) return;
  let shortened = false;
  // Never leave half an escaped "\${" behind.
  const shorten = (text: string, limit: number) => {
    shortened = true;
    return `${cut(text, limit).replace(/\\\$?$/, "")}…`;
  };
  const content = (value: any, limit: number): any => {
    if (typeof value === "string") return value.length > limit && !value.startsWith("data:") ? shorten(value, limit) : value;
    if (Array.isArray(value)) {
      const count = Math.max(1, Math.floor(limit / 40));
      if (value.length > count) shortened = true;
      return value.slice(0, count).map((item) => content(item, limit));
    }
    if (!isObj(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "type" ? item : content(item, limit)]));
  };
  const component = (item: Obj, limit: number) => {
    if (item.component === "Block") item.spec = content(item.spec, limit);
    else if (item.component === "Text") {
      if (typeof item.text === "string") item.text = content(item.text, limit);
      // Cutting real expressions would break them; only literal (escaped) text is shortened.
      else if (isObj(item.text) && isObj(item.text.args) && typeof item.text.args.value === "string" && !/(^|[^\\])\$\{/.test(item.text.args.value)) {
        item.text.args.value = content(item.text.args.value, limit);
      }
    }
  };
  const componentsIn = (list: Obj[]) => list.flatMap((message) =>
    (((message.createSurface ?? message.updateComponents) as Obj | undefined)?.components ?? []) as Obj[]);
  const shortenAll = (list: Obj[]) => {
    shortened = false;
    for (let limit = 4000; limit >= 40 && size(list) > MAX_MESSAGE_BYTES; limit = Math.floor(limit * 0.7)) {
      for (const item of componentsIn(list)) component(item, limit);
      for (const message of list) {
        const body = (message.createSurface ?? message.updateComponents) as Obj | undefined;
        if (body?.dataModel !== undefined) body.dataModel = content(body.dataModel, limit);
        const update = message.updateDataModel as Obj | undefined;
        if (update?.value !== undefined) update.value = content(update.value, limit);
      }
    }
  };
  const isMedia = (item: Obj) => ["Image", "AudioPlayer", "Video"].includes(item.component as string);
  let replaced = 0;
  let replacedBlocks = 0;
  let unbound = 0;
  // A component can be reached through two bindings; only the first caption keeps its description.
  const toCaption = (item: Obj): boolean => {
    if (!isMedia(item) && item.component !== "Block") return false;
    const spec = isObj(item.spec) ? item.spec : {};
    const label = str(item.description) ?? (item.component === "Block"
      ? str(spec.title) ?? `${str(spec.type) ?? "Block"} removed to fit the 48 KiB card limit`
      : `${item.component} removed to fit the 48 KiB card limit`);
    for (const key of Object.keys(item)) if (key !== "id") delete item[key];
    Object.assign(item, { component: "Text", text: textValue(label), variant: "caption" });
    return true;
  };
  // Inline media cannot be shortened without corrupting it, so give up the largest ones, only as many as needed,
  // whether the bytes sit in a component or behind a data-model binding that nothing else reads.
  const inlineSize = (value: unknown) => typeof value === "string" && value.startsWith("data:") ? value.length : 0;
  const pictureSize = (value: unknown): number => Array.isArray(value)
    ? value.reduce((sum, item) => sum + pictureSize(item), 0)
    : isObj(value) ? inlineSize(value.src) : inlineSize(value);
  const blockMediaSize = (value: unknown): number => {
    if (!isObj(value)) return 0;
    const nested = (items: unknown): number => Array.isArray(items) ? items.reduce((sum, item) => sum + blockMediaSize(item), 0) : blockMediaSize(items);
    switch (value.type) {
      case "image-group": return Array.isArray(value.items) ? value.items.reduce((sum, item) => sum + pictureSize(item), 0) : pictureSize(value.items);
      case "compare": return pictureSize(value.before) + pictureSize(value.after);
      case "entity-card": return pictureSize(value.image);
      case "x-post": return Array.isArray(value.posts) ? value.posts.reduce((sum, post) =>
        sum + (isObj(post) ? pictureSize(post.images) : 0), 0) : 0;
      case "carousel": return nested(value.items);
      case "accordion": return Array.isArray(value.items) ? value.items.reduce((sum, item) =>
        sum + (isObj(item) ? nested(item.items ?? item.content ?? item.children) : 0), 0) : 0;
      case "list": return Array.isArray(value.items) ? value.items.reduce((sum, item) =>
        sum + (isObj(item) && item.type ? blockMediaSize(item) : 0), 0) : 0;
      default: return 0;
    }
  };
  const all = componentsIn(messages as Obj[]);
  const drops: { weight: number; drop: () => void }[] = [];
  const bindings = new Map<string, Set<Obj>>();
  for (const item of all) {
    if (item.component !== "Block") continue;
    const weight = blockMediaSize(item.spec);
    if (weight) drops.push({ weight, drop: () => { if (toCaption(item)) replacedBlocks++; } });
  }
  for (const item of all.filter(isMedia)) {
    const slots = item.component === "Video" ? [item.url, item.posterUrl] : [item.url];
    const weight = slots.reduce<number>((sum, slot) => sum + inlineSize(slot), 0);
    if (weight) drops.push({ weight, drop: () => { if (toCaption(item)) replaced++; } });
    for (const slot of slots) {
      if (isObj(slot) && typeof slot["@path"] === "string") {
        bindings.set(slot["@path"], (bindings.get(slot["@path"]) ?? new Set<Obj>()).add(item));
      }
    }
  }
  const reads = readPaths(all);
  for (const [path, users] of bindings) {
    if (reads.some((read) => path === read || path.startsWith(`${read.replace(/\/$/, "")}/`))) continue;
    const holders = modelHolders(messages as Obj[], path);
    const weight = holders.reduce((sum, { node, key }) => sum + inlineSize(node[key]), 0);
    if (weight) drops.push({ weight, drop: () => {
      for (const { node, key } of holders) node[key] = null;
      users.forEach(toCaption);
      unbound++;
    } });
  }
  drops.sort((left, right) => right.weight - left.weight);
  for (let next = 0; ; next++) {
    const trial = structuredClone(messages) as Obj[];
    shortenAll(trial);
    if (size(trial) <= MAX_MESSAGE_BYTES || !drops[next]) {
      messages.splice(0, messages.length, ...trial);
      break;
    }
    drops[next].drop();
  }
  if (replaced) notes.push(`replaced ${replaced} oversized media component${replaced === 1 ? "" : "s"} to fit the 48 KiB card limit`);
  if (replacedBlocks) notes.push(`replaced ${replacedBlocks} oversized block component${replacedBlocks === 1 ? "" : "s"} to fit the 48 KiB card limit`);
  if (unbound) notes.push(`removed ${unbound} oversized media binding${unbound === 1 ? "" : "s"} stored in the data model to fit the 48 KiB card limit`);
  if (shortened) notes.push("shortened long content to fit the 48 KiB card limit");
}

// "1." and "a)" need a space or CJK text after them, so that "3.12" and "e.g." are not items.
const listItem = /^ {0,3}(?:[-*+][ \t]+|(?:\d{1,2}|[A-Ha-h])(?:、[ \t]*|[.)](?:[ \t]+|(?=[^\x00-\x7f]))))(\[[ xX]?\]\s*)?(\S.*)$/;
const choicePrompt = /^\s*(?:#{1,6}\s+)?(?:\*\*|__)?(?:(?:please\s+)?(?:choose|select|pick|which)\b|(?:请\s*)?(?:选择|选(?:一个|一项|一种|哪|\s)|挑选|勾选|从[^。！？]*选择))/i;

type OptionList = { first: number; end: number; options: RegExpExecArray[]; flat: boolean };

// Treat ** between ASCII operands as an operator without blocking adjacent CJK emphasis.
const stripEmphasis = (text: string): string => text.replace(
  /(?!(?<=[\w)\]])\*\*[\w(])\*\*(?=\S)(.*?\S)(?!(?<=[\w)\]])\*\*[\w(])\*\*|(?<![\p{L}\p{N}])__(?=\S)(.*?\S)__(?![\p{L}\p{N}])/gu,
  (_token, bold, underlined) => stripEmphasis(bold ?? underlined));

function plainLabel(text: string): string {
  // Hide code spans from emphasis matching, including any literal placeholders in the input.
  const literals: string[] = [];
  const masked = text.replace(/(?<!`)(`+)(?!`)(.*?)(?<!`)\1(?!`)|\0/gu, (token, ticks, code) => {
    literals.push(ticks ? code : token);
    return "\0";
  });
  let index = 0;
  return stripEmphasis(masked).replaceAll("\0", () => literals[index++]);
}

/**
 * Finds the list that holds the answers of a question. A list of finished work
 * or of facts before a separate question is context, not a set of choices.
 */
function findOptions(lines: string[]): OptionList | undefined {
  let lead = "";
  let groups = 0;
  let last: OptionList | undefined;
  const prompted: OptionList[] = [];
  const indent = (line: string) => line.replace(/\t/g, "    ").search(/\S/);
  for (let index = 0; index < lines.length;) {
    const marker = fenceMarker.exec(lines[index])?.[1];
    if (marker) {
      while (++index < lines.length && !closesFence(lines[index], marker)) {}
      index++;
      lead = "";
      continue;
    }
    if (!listItem.test(lines[index])) {
      if (lines[index].trim()) lead = lines[index];
      index++;
      continue;
    }
    const first = index;
    const options: RegExpExecArray[] = [];
    // Sub-items and continuation lines cannot be turned into choices without losing or inventing some.
    let flat = true;
    let separated = false;
    for (; index < lines.length; index++) {
      const line = lines[index];
      if (!line.trim()) {
        separated = true;
        continue;
      }
      const match = listItem.exec(line);
      if (indent(line) >= indent(lines[first]) + 2) flat = false;
      else if (match) options.push(match);
      else {
        if (!separated && !fenceMarker.test(line) && !/^ {0,3}(?:#{1,6}(?:[ \t]|$)|>)/.test(line)) flat = false;
        break;
      }
      separated = false;
    }
    groups++;
    if (options.length >= 2) {
      last = { first, end: index, options, flat };
      if (choicePrompt.test(lead) || /[?？]\s*$/.test(lead)) prompted.push(last);
    }
    lead = "";
  }
  if (prompted.length) return prompted.length === 1 && prompted[0].flat ? prompted[0] : undefined;
  if (groups !== 1 || !last?.flat) return undefined;
  const after = lines.slice(last.end).find((line) => line.trim()) ?? "";
  if (choicePrompt.test(after)) return last;
  return !/[?？]/.test(after) && last.options.every((match) => /^\[ \]/.test(match[1] ?? "")) ? last : undefined;
}

/** Turns chat Markdown into components; a question with a list of choices becomes a choice form. */
export function textToComponents(text: string, interactive: boolean): Obj[] {
  if (!interactive) return chunks(text.trim()).map((chunk) => ({ type: "Markdown", text: chunk }));
  // Keep the first line's indentation: it decides what counts as a sub-item.
  const lines = text.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd().split(/\r?\n/);
  const found = findOptions(lines);
  const options = found?.options.map((match) => {
    const label = plainLabel(match[2]).trim();
    return { label, value: label };
  });
  // Option data cannot carry "${", so such a list stays literal text above a text box.
  const useChoices = found && options && !options.some(({ value }) => value.includes("${"));
  const question = (useChoices ? [...lines.slice(0, found.first), ...lines.slice(found.end)] : lines).join("\n").trim();
  let input: Obj;
  if (useChoices) {
    const multiple = found.options.some((match) => match[1]) || /多选|可多选|select all|multiple/i.test(question);
    input = { id: "answer", component: "ChoicePicker", label: multiple ? "可多选" : "请选择",
      variant: multiple ? "multipleSelection" : "mutuallyExclusive",
      options,
      value: { "@path": "/answer" } };
  } else input = { id: "answer", component: "TextField", label: "回答", variant: "longText", value: { "@path": "/answer" } };
  return [...(question ? chunks(question).map((chunk) => ({ type: "Markdown", text: chunk })) : []), input];
}

function plainText(messages: unknown[]): string {
  const parts: string[] = [];
  const visit = (value: unknown, key?: string, inBlock = false): void => {
    if (typeof value === "string") {
      if (value && (inBlock ? key !== "type" && !value.startsWith("data:") : key === "text" || key === "label" || key === "title")) parts.push(value);
    } else if (Array.isArray(value)) value.forEach((item) => visit(item, key, inBlock));
    else if (isObj(value)) {
      if (!inBlock && key === "text" && value["@call"] === "formatString" && isObj(value.args) &&
          typeof value.args.value === "string" && !/(^|[^\\])\$\{/.test(value.args.value)) {
        parts.push(value.args.value.replace(/\\\$\{/g, "${"));
      } else for (const [name, item] of Object.entries(value)) visit(item, name, inBlock || name === "spec");
    }
  };
  visit(messages);
  return parts.join("\n").slice(0, 2000) || "A2UI card";
}

export type ToolArguments = { messages: unknown[]; fallbackText: string; timeoutMs?: number; notes?: string[] };

/** Deduplicates notes with their counts and reports how many distinct notes were omitted. */
function summarizeNotes(notes: string[]): string[] {
  const counts = new Map<string, number>();
  for (const note of notes) counts.set(note, (counts.get(note) ?? 0) + 1);
  const unique = [...counts];
  const shown = unique.slice(0, 12).map(([note, count]) => count > 1 ? `${note} (x${count})` : note);
  const omitted = unique.length - shown.length;
  if (omitted > 0) shown.push(`and ${omitted} more distinct diagnostic${omitted === 1 ? "" : "s"} omitted`);
  return shown;
}

/** Peels the wrappers that models and tool-call bridges add around the content. */
function unwrap(record: Obj, notes: string[]): Obj {
  for (let depth = 0; depth < 4; depth++) {
    const inner = record.spec ?? record.arguments;
    if (record.messages !== undefined || record.component !== undefined || inner === undefined) break;
    const next = typeof inner === "string" ? requireJson(inner, notes) : inner;
    if (!isObj(next) && !Array.isArray(next)) break;
    record = { ...record, spec: undefined, arguments: undefined, ...(Array.isArray(next) ? { messages: next } : next) };
  }
  return record;
}

export function translateArguments(args: unknown, interactive: boolean): ToolArguments {
  const notes: string[] = [];
  const parsed = typeof args === "string" ? requireJson(args, notes) ?? { text: args } : args;
  const record = unwrap(Array.isArray(parsed) ? { messages: parsed } : isObj(parsed) ? parsed : {}, notes);
  let source = pick(record, "messages", "components", "surface");
  if (source === undefined && (record.createSurface || record.component || record.type)) source = [record];
  // A bare {title, items} or {title, children} object is one column of content.
  if (source === undefined && Array.isArray(record.items ?? record.children)) {
    source = [{ type: "column", title: record.title, children: record.items ?? record.children }];
  }
  let text = str(pick(record, "text", "markdown", "content"));
  if (typeof source === "string") {
    const json = requireJson(source, notes);
    if (json === undefined) text = source;
    source = json;
  }
  if (Array.isArray(source) && source.length === 1 && typeof source[0] === "string") {
    const json = requireJson(source[0], notes);
    if (json === undefined) {
      text = source[0];
      source = undefined;
    } else source = json;
  }
  let list: unknown[] = Array.isArray(source) ? source : isObj(source) ? [source] : [];
  list = list.flatMap((entry) => {
    const json = typeof entry === "string" ? requireJson(entry, notes) : undefined;
    if (json !== undefined) return Array.isArray(json) ? json : [json];
    return typeof entry === "string" ? textToComponents(entry, false) : [entry];
  });
  if (record.components === source && record.dataModel !== undefined) list = [{ components: list, dataModel: record.dataModel }];
  // A tool call may carry only fallbackText. This must happen before pi checks messages against the schema.
  if (!list.length) text ||= str(record.fallbackText);
  if (!list.length && text) list = textToComponents(text, interactive);
  const messages = list.length ? toMessages(list, interactive, notes) : [];
  const fallback = str(record.fallbackText) ?? text ?? plainText(messages);
  if (!interactive) fitSize(messages, notes);
  const timeout = Number(record.timeoutMs);
  return {
    messages,
    fallbackText: fallback.slice(0, 2000),
    ...(record.timeoutMs !== undefined && timeout > 0 ? { timeoutMs: Math.round(Math.min(3600000, Math.max(1000, timeout))) } : {}),
    ...(notes.length ? { notes: summarizeNotes(notes) } : {}),
  };
}
