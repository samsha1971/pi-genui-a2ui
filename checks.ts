import { analyzeRegex } from "@a2ui/web_core";
import { DataContext } from "@a2ui/web_core/resolution";
import { DataModel } from "@a2ui/web_core/state";
import { CheckRuleSchema, ValidationResultSchema, V10_VALIDATION_FUNCTION_IMPLEMENTATIONS } from "@a2ui/web_core/v1_0";

const validators = new Map(V10_VALIDATION_FUNCTION_IMPLEMENTATIONS.map((validator) => [validator.name, validator]));
const context = new DataContext(new DataModel(), "/");

export type InputCheck = {
  name: string;
  args: Record<string, unknown>;
  message?: string;
};

export function parseInputChecks(value: unknown, path: string): InputCheck[] {
  if (!Array.isArray(value) || value.length > 8) throw new Error("Input checks must be an array of at most 8 rules");
  return value.map((raw) => {
    const parsed = CheckRuleSchema.safeParse(raw);
    if (!parsed.success) throw new Error(`Invalid input check: ${parsed.error.message}`);
    const condition = parsed.data.condition;
    if (typeof condition["@call"] !== "string" || !validators.has(condition["@call"])) {
      throw new Error("Input checks require a supported validation function");
    }
    if (Object.keys(condition).some((key) => key !== "@call" && key !== "args")) {
      throw new Error("Unsupported input check condition");
    }
    const args = condition.args;
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Invalid input check arguments");
    const input = args.value;
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).length !== 1 || input["@path"] !== path) {
      throw new Error("Input checks must reference their own input binding");
    }
    const name = condition["@call"];
    const validator = validators.get(name);
    if (!validator) throw new Error(`Unsupported input check: ${name}`);
    const validArgs = validator.schema.safeParse(args);
    if (!validArgs.success) throw new Error(`Invalid ${name} check: ${validArgs.error.message}`);
    if (name === "regex") {
      const analysis = analyzeRegex(args.pattern);
      if (!analysis.ok) throw new Error(`Invalid or unsafe regex pattern: ${analysis.reason}`);
    }
    return { name, args: { ...args }, message: parsed.data.message };
  });
}

export function checkInput(check: InputCheck, value: unknown): string | undefined {
  const validator = validators.get(check.name);
  if (!validator) throw new Error(`Unsupported input check: ${check.name}`);
  const result = ValidationResultSchema.parse(validator.execute({ ...check.args, value }, context));
  return result.valid ? undefined : check.message ?? result.message ?? "Invalid value.";
}
