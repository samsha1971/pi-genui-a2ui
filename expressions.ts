import { analyzeRegex } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { ExpressionParser } from "@a2ui/web_core/expressions";
import { BlockApi } from "./blocks.ts";

const allowedFunctions = new Set([
  "formatString", "formatNumber", "formatCurrency", "formatDate", "pluralize",
  "required", "regex", "length", "numeric", "email", "and", "or", "not", "@index",
]);
const forbiddenKeys = new Set(["__proto__", "prototype", "constructor"]);
const parser = new ExpressionParser();

export function isAllowedFunction(name: string): boolean {
  return allowedFunctions.has(name);
}

export function validatePath(value: unknown, allowRelative = false): void {
  if (typeof value !== "string" || !value || (!allowRelative && !value.startsWith("/")) || value.length > 256) {
    throw new Error(`Bindings must use ${allowRelative ? "a" : "an absolute"} JSON pointer of at most 256 characters`);
  }
  const segments = value.split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
  if (segments.some((part) => forbiddenKeys.has(part))) throw new Error("Binding contains a forbidden path segment");
}

export function validateRegexPattern(value: unknown): void {
  if (typeof value !== "string") throw new Error("Invalid regex pattern");
  const analysis = analyzeRegex(value);
  if (!analysis.ok) throw new Error(`Invalid or unsafe regex pattern: ${analysis.reason}`);
}

export function validateFormatString(value: string, allowRelative: boolean, depth = 0): void {
  if (depth > 24 || value.length > 8000) throw new Error("Format expression exceeds limits");
  for (const part of parser.parse(value)) validatePart(part, allowRelative, depth + 1);
}

function validatePart(value: unknown, allowRelative: boolean, depth: number): void {
  if (depth > 24) throw new Error("Format expression exceeds limits");
  if (value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) validatePart(item, allowRelative, depth + 1);
    return;
  }
  if ("path" in value) {
    validatePath(value.path, allowRelative);
    return;
  }
  if (!("call" in value) || typeof value.call !== "string" || !isAllowedFunction(value.call)) {
    throw new Error("Unsupported A2UI function in formatString");
  }
  if (!("args" in value) || !value.args || typeof value.args !== "object" || Array.isArray(value.args)) {
    throw new Error("Invalid formatString function arguments");
  }
  if (value.call === "regex") validateRegexPattern("pattern" in value.args ? value.args.pattern : undefined);
  for (const [key, item] of Object.entries(value.args)) {
    if (forbiddenKeys.has(key) || key.startsWith("@")) throw new Error(`Unsupported JSON property: ${key}`);
    if (value.call === "formatString" && key === "value" && typeof item === "string") {
      validateFormatString(item, allowRelative, depth + 1);
    } else {
      validatePart(item, allowRelative, depth + 1);
    }
  }
}

export const safeCatalog = basicCatalog.copyWith({
  components: [...basicCatalog.components.values(), BlockApi as never],
  functions: [...basicCatalog.functions.values()].map((fn) => {
    if (fn.name !== "formatString") return fn;
    return {
      ...fn,
      execute(args, context, signal) {
        if (typeof args.value === "string") validateFormatString(args.value, true);
        return fn.execute(args, context, signal);
      },
    };
  }),
});
