// Gemini's schema form: the OpenAPI subset with upper-case type names.

import type { JsonSchema } from '../core/tools.ts';

export function toGeminiSchema(schema: JsonSchema): Record<string, unknown> {
  const out: Record<string, unknown> = { type: schema.type.toUpperCase() };
  if (schema.description) out.description = schema.description;
  if (schema.enum) out.enum = [...schema.enum];
  if (schema.items) out.items = toGeminiSchema(schema.items);
  if (schema.properties) {
    out.properties = Object.fromEntries(Object.entries(schema.properties).map(([key, child]) => [key, toGeminiSchema(child)]));
    // The model reasons in this order, so the schema's own order is kept.
    out.propertyOrdering = Object.keys(schema.properties);
  }
  if (schema.required?.length) out.required = [...schema.required];
  return out;
}
