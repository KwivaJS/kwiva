// Convert a Kwiva-owned tool input into the JSON Schema advertised in
// tools/list (ADR-0021 D3). Field descriptions flow straight through.

import type {
  McpFieldMap,
  McpInput,
  McpJsonField,
  McpStandardSchema,
} from "../contract/types";

function isStandardSchema(input: McpInput): input is McpStandardSchema {
  return typeof input === "object" && input !== null && "~standard" in input;
}

function fieldToJson(field: McpJsonField): Record<string, unknown> {
  const out: Record<string, unknown> = { type: field.type };
  if (field.description !== undefined) out.description = field.description;
  if (field.enum !== undefined) out.enum = [...field.enum];
  if (field.items !== undefined) out.items = fieldToJson(field.items);
  if (field.properties !== undefined) {
    out.properties = mapToJson(field.properties).properties;
  }
  return out;
}

/** Build a root JSON Schema from a simple field map. */
export function mapToJson(fields: McpFieldMap): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, field] of Object.entries(fields)) {
    properties[key] = fieldToJson(field);
    if (field.required === true) required.push(key);
  }
  return {
    type: "object",
    properties,
    ...(required.length === 0 ? {} : { required }),
  };
}

/** JSON Schema advertised for a tool, derived from its Kwiva-owned input. */
export function inputToJsonSchema(input: McpInput): Record<string, unknown> {
  if (!isStandardSchema(input)) return mapToJson(input);
  const converter = input["~standard"].jsonSchema;
  if (converter === undefined) {
    return { type: "object", properties: {} };
  }
  try {
    return converter.input({ target: "draft-2020-12" });
  } catch {
    return { type: "object", properties: {} };
  }
}
