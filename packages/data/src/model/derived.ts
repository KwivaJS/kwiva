// Derived attributes — accessors (computed on read) and mutators (applied on
// write), declared with `options.accessors` / `options.mutators`.

export type AccessorFn = (row: Record<string, unknown>) => unknown;
export type MutatorFn = (
  value: unknown,
  data: Record<string, unknown>
) => unknown;

export type AccessorMap = Record<string, AccessorFn>;
export type MutatorMap = Record<string, MutatorFn>;

/**
 * Define accessors on an instance as enumerable getters, so `post.fullName`
 * reads like a real column and `toJSON()` includes it.
 */
export function attachAccessors(
  instance: Record<string, unknown>,
  accessors: AccessorMap | undefined
): void {
  if (accessors === undefined) return;
  for (const [name, fn] of Object.entries(accessors)) {
    if (name in instance) continue;
    Object.defineProperty(instance, name, {
      get() {
        return fn(instance);
      },
      enumerable: true,
      configurable: true,
    });
  }
}

/** Apply field mutators in place before persistence. */
export function applyMutators(
  mutators: MutatorMap | undefined,
  data: Record<string, unknown>
): void {
  if (mutators === undefined) return;
  for (const [field, fn] of Object.entries(mutators)) {
    if (field in data && data[field] !== undefined) {
      data[field] = fn(data[field], data);
    }
  }
}
