// The extended "Block" component: one dsh-genui style display node ({type, ...}).
// Shared by the extension and the browser card, so it must stay free of Node imports.
import { z } from "zod";

export const BlockApi = {
  name: "Block",
  schema: z.object({ spec: z.record(z.unknown()), weight: z.number().optional(), "@accessibility": z.any().optional() }).strict(),
};

type Shape = { required?: string[][]; fields: string };

/** Fields the renderer reads. Each `required` group needs at least one of its names. */
export const blockTypes: Record<string, Shape> = {
  table: { required: [["rows", "data"]], fields: "title columns headers rows data types total filter export wrap" },
  chart: { required: [["data", "series"]], fields: "title kind preset data series unit" },
  stat: { required: [["value"]], fields: "label title value delta spark size" },
  hero: { required: [["title"]], fields: "title subtitle value label delta spark tone" },
  progress: { required: [["value"]], fields: "label title value valueLabel variant target" },
  badge: { required: [["label", "text"]], fields: "label text tone icon" },
  callout: { required: [["content", "text"]], fields: "title content text tone" },
  steps: { required: [["steps", "items"]], fields: "title steps items current" },
  timeline: { required: [["items"]], fields: "title items" },
  keyvalue: { required: [["pairs", "items"]], fields: "title pairs items" },
  list: { required: [["items"]], fields: "title items" },
  code: { required: [["code", "content", "text"]], fields: "title lang language code content text" },
  diff: { required: [["diffs", "newText", "oldText"]], fields: "title diffs path oldText newText" },
  json: { required: [["value", "data"]], fields: "title value data" },
  "file-tree": { required: [["items"]], fields: "title items" },
  accordion: { required: [["items"]], fields: "title items" },
  quiz: { required: [["question"], ["options"]], fields: "title question options answer explanation" },
  compare: { required: [["before"], ["after"]], fields: "title before after mode height" },
  carousel: { required: [["items"]], fields: "title items" },
  "image-group": { required: [["items"]], fields: "title items" },
  avatar: { required: [["name"]], fields: "name color" },
  arrow: { fields: "dir label length" },
  spacer: { fields: "" },
  blocks: { required: [["rows"]], fields: "title rows columns caption" },
  link: { required: [["label", "href"]], fields: "label href" },
  copy: { required: [["text"]], fields: "label text" },
  svg: { required: [["code"]], fields: "title code height" },
  "entity-card": { required: [["name"]], fields: "name image imageAlt description metadata href sourceLabel" },
  "x-post": { required: [["posts"]], fields: "author posts timestamp limit" },
  "linkedin-post": { required: [["text"]], fields: "author text timestamp" },
  popover: { required: [["content"]], fields: "label content" },
  breadcrumb: { required: [["items"]], fields: "items" },
};

/** dsh-genui types that need an engine this card does not ship; their source is shown instead. */
export const sourceOnlyTypes = ["mermaid", "echart", "plot", "diagram", "schedule", "gantt", "scene3d", "map", "visual", "qrcode"];

const MAX_ROWS = 100;
const MAX_STRING = 7900;
const forbidden = new Set(["__proto__", "prototype", "constructor"]);

export function blockName(type: string): string | undefined {
  const key = type.toLowerCase().replace(/[-_\s]/g, "");
  return [...Object.keys(blockTypes), ...sourceOnlyTypes].find((name) => name.replace(/-/g, "") === key);
}

/** Truncates without splitting a surrogate pair. */
export function cut(text: string, length: number): string {
  const code = text.charCodeAt(length - 1);
  return text.slice(0, code >= 0xd800 && code <= 0xdbff ? length - 1 : length);
}

/** Block specs are display data, so A2UI expression checks must not look inside them. */
export function withoutBlockSpecs(message: unknown): unknown {
  if (!message || typeof message !== "object") return message;
  return Object.fromEntries(Object.entries(message).map(([operation, body]) => {
    const components = (body as { components?: unknown } | null)?.components;
    if (!Array.isArray(components)) return [operation, body];
    return [operation, { ...(body as object), components: components.map((component) => {
      if (!component || typeof component !== "object" || (component as { component?: unknown }).component !== "Block") return component;
      const { spec: _spec, ...rest } = component as Record<string, unknown>;
      return rest;
    }) }];
  }));
}

function clean(value: unknown, notes: string[], depth: number): unknown {
  if (typeof value === "string") {
    if (value.length <= MAX_STRING || value.startsWith("data:image/")) return value;
    notes.push(`truncated a string of ${value.length} characters to ${MAX_STRING}`);
    return `${cut(value, MAX_STRING)}…`;
  }
  if (!value || typeof value !== "object") return value;
  if (depth > 10) {
    notes.push("flattened data nested deeper than 10 levels");
    return cut(JSON.stringify(value), MAX_STRING);
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_ROWS) notes.push(`kept ${MAX_ROWS} of ${value.length} items`);
    return value.slice(0, MAX_ROWS).map((item) => clean(item, notes, depth + 1));
  }
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !forbidden.has(key))
    .map(([key, item]) => [key, clean(item, notes, depth + 1)]));
}

/** Bounds a node and reports everything the card will not draw as written. */
export function prepareBlock(spec: Record<string, unknown>, notes: string[]): Record<string, unknown> {
  const given = String(spec.type ?? "unknown");
  const type = blockName(given) ?? given;
  const node = clean({ ...spec, type }, notes, 0) as Record<string, unknown>;
  // JSON viewers may hold any keys, including ones A2UI reserves, so ship them as text.
  if (type === "json") {
    for (const key of ["value", "data"]) {
      if (node[key] !== undefined && typeof node[key] !== "string") node[key] = JSON.stringify(node[key], null, 2);
    }
  }
  const shape = Object.hasOwn(blockTypes, type) ? blockTypes[type] : undefined;
  if (!shape) {
    notes.push(`${type}: not drawable in this card, its source is shown`);
    return node;
  }
  for (const group of shape.required ?? []) {
    if (!group.some((name) => node[name] !== undefined)) notes.push(`${type}: missing ${group.join(" or ")}, its source is shown`);
  }
  const known = new Set(["type", "id", "weight", ...shape.fields.split(" ")]);
  const ignored = Object.keys(node).filter((key) => !known.has(key));
  if (ignored.length) notes.push(`${type}: ignored fields ${ignored.join(", ")}`);
  return node;
}

export function isDrawable(node: Record<string, unknown>): boolean {
  const type = String(node.type);
  if (!Object.hasOwn(blockTypes, type)) return false;
  return (blockTypes[type].required ?? []).every((group) => group.some((name) => node[name] !== undefined));
}
