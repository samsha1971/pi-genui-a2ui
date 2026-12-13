import { DataContext } from "@a2ui/web_core/resolution";
import { DataModel } from "@a2ui/web_core/state";
import { AndImplementation, CheckRuleSchema, NotImplementation, OrImplementation, ValidationResultSchema, V10_VALIDATION_FUNCTION_IMPLEMENTATIONS } from "@a2ui/web_core/v1_0";
import { validatePath, validateRegexPattern } from "./expressions.ts";

const validators = new Map(V10_VALIDATION_FUNCTION_IMPLEMENTATIONS.map((validator) => [validator.name, validator]));
const logicalFunctions = new Map([AndImplementation, OrImplementation, NotImplementation].map((fn) => [fn.name, fn]));
const context = new DataContext(new DataModel(), "/");

type CheckExpression =
  | { kind: "literal"; value: boolean }
  | { kind: "input"; path: string }
  | { kind: "validation"; name: string; args: Record<string, unknown>; path: string }
  | { kind: "logical"; name: string; operands: CheckExpression[] };

export type InputCheck = {
  expression: CheckExpression;
  paths: string[];
  message?: string;
};

export function validateRegexCalls(value: unknown, depth = 0): void {
  if (depth > 24) throw new Error("JSON nesting exceeds 24 levels");
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) validateRegexCalls(item, depth + 1);
    return;
  }
  if (("@call" in value && value["@call"] === "regex") || ("call" in value && value.call === "regex")) {
    if (!("args" in value) || !value.args || typeof value.args !== "object" || !("pattern" in value.args)) {
      throw new Error("Invalid regex arguments");
    }
    validateRegexPattern(value.args.pattern);
  }
  for (const item of Object.values(value)) validateRegexCalls(item, depth + 1);
}

function checkPath(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 1 ||
      !("@path" in value) || typeof value["@path"] !== "string" || !value["@path"].startsWith("/") ||
      value["@path"].length > 256) {
    throw new Error("Input checks must reference an absolute input binding");
  }
  const path = value["@path"];
  validatePath(path);
  return path;
}

function parseExpression(value: unknown): { expression: CheckExpression; paths: string[] } {
  if (typeof value === "boolean") return { expression: { kind: "literal", value }, paths: [] };
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid input check condition");
  if ("@path" in value) {
    const path = checkPath(value);
    return { expression: { kind: "input", path }, paths: [path] };
  }
  if (!("@call" in value) || typeof value["@call"] !== "string" ||
      Object.keys(value).some((key) => key !== "@call" && key !== "args")) {
    throw new Error("Unsupported input check condition");
  }
  const name = value["@call"];
  const args = "args" in value ? value.args : undefined;
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Invalid input check arguments");
  const validator = validators.get(name);
  const logical = logicalFunctions.get(name);
  const fn = validator ?? logical;
  if (!fn) throw new Error(`Unsupported input check: ${name}`);
  const validArgs = fn.schema.safeParse(args);
  if (!validArgs.success) throw new Error(`Invalid ${name} check: ${validArgs.error.message}`);
  if (validator) {
    const input = "value" in args ? args.value : undefined;
    const path = checkPath(input);
    if (name === "regex") {
      validateRegexPattern("pattern" in args ? args.pattern : undefined);
    }
    return { expression: { kind: "validation", name, args: { ...args }, path }, paths: [path] };
  }
  let operands: unknown[];
  if (name === "not" && "value" in args) operands = [args.value];
  else if ("values" in args && Array.isArray(args.values)) operands = args.values;
  else throw new Error(`Invalid ${name} check arguments`);
  const parsed = operands.map(parseExpression);
  return {
    expression: { kind: "logical", name, operands: parsed.map((item) => item.expression) },
    paths: [...new Set(parsed.flatMap((item) => item.paths))],
  };
}

export function parseInputChecks(value: unknown, path?: string): InputCheck[] {
  if (!Array.isArray(value) || value.length > 8) throw new Error("Input checks must be an array of at most 8 rules");
  return value.map((raw) => {
    const parsed = CheckRuleSchema.safeParse(raw);
    if (!parsed.success) throw new Error(`Invalid input check: ${parsed.error.message}`);
    const result = parseExpression(parsed.data.condition);
    if (path !== undefined && !result.paths.includes(path)) {
      throw new Error("Input checks must reference their own input binding");
    }
    return { expression: result.expression, paths: result.paths, message: parsed.data.message };
  });
}

function evaluateExpression(expression: CheckExpression, getValue: (path: string) => unknown): unknown {
  if (expression.kind === "literal") return expression.value;
  if (expression.kind === "input") return getValue(expression.path);
  if (expression.kind === "validation") {
    const validator = validators.get(expression.name);
    if (!validator) throw new Error(`Unsupported input check: ${expression.name}`);
    return ValidationResultSchema.parse(validator.execute({ ...expression.args, value: getValue(expression.path) }, context));
  }
  const logical = logicalFunctions.get(expression.name);
  if (!logical) throw new Error(`Unsupported input check: ${expression.name}`);
  const operands = expression.operands.map((operand) => evaluateExpression(operand, getValue));
  return logical.execute(expression.name === "not" ? { value: operands[0] } : { values: operands }, context);
}

export function checkInput(check: InputCheck, getValue: (path: string) => unknown): string | undefined {
  const evaluated = evaluateExpression(check.expression, getValue);
  if (check.expression.kind === "input") {
    const negated = NotImplementation.execute({ value: evaluated }, context);
    if (typeof negated !== "boolean") throw new Error("Invalid input check result");
    return negated ? check.message ?? "Invalid value." : undefined;
  }
  const result = typeof evaluated === "boolean" ? { valid: evaluated, message: undefined } : ValidationResultSchema.parse(evaluated);
  return result.valid ? undefined : check.message ?? result.message ?? "Invalid value.";
}
