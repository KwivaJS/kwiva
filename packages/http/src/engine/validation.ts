// Output validation — one Standard Schema driver shared by the HTTP dispatch
// pipeline and the legacy handle-phase compiler.

/**
 * Validate a handler result against the route output schema. Supports
 * Standard Schema (valibot/zod) and Zod objects without `~standard`.
 */
export async function validateOutput(
  schema: unknown,
  value: unknown
): Promise<{ ok: true; value: unknown } | { ok: false; issues: unknown[] }> {
  const standard = (
    schema as { "~standard"?: { validate(v: unknown): unknown } }
  )["~standard"];
  if (standard === undefined || typeof standard.validate !== "function") {
    if ((schema as { parse?: unknown }).parse !== undefined) {
      // Zod object without ~standard; drive via .safeParse through the same shape.
      const parsed = (
        schema as {
          safeParse(v: unknown): {
            success: boolean;
            data?: unknown;
            error?: { issues: unknown[] };
          };
        }
      ).safeParse(value);
      if (!parsed.success)
        return { ok: false, issues: parsed.error?.issues ?? [] };
      return { ok: true, value: parsed.data };
    }
    throw new Error("route contract is not a Standard Schema (valibot/zod)");
  }
  const result = (await standard.validate(value)) as
    { value: unknown } | { issues: unknown[] };
  if ("issues" in result) return { ok: false, issues: result.issues };
  return { ok: true, value: (result as { value: unknown }).value };
}
