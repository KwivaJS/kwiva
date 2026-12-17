// PGLite SQL adapter for the OpenWorkflow Postgres backend (engine-only).
//
// `BackendPostgres` is written against porsager's `postgres` client: tagged
// templates, identifier helpers, JSON parameters, and `reserve()` for
// transactions. PGLite speaks Postgres through its own API, so this file
// projects that small client surface onto a `PgliteLike` instance. Results
// are normalized to what the backend expects: camelCase columns, Date
// timestamps, and camelized JSON keys (matching `postgres`'s toCamel).
//
// Transactions are the subtle part: PGLite is one connection. `reserve()`
// therefore starts a PGLite transaction and holds it open until `release()`,
// which excludes every other query in the process for the whole unit of work.
// The backend's own BEGIN/COMMIT/ROLLBACK statements are absorbed by the
// facade because PGLite's wrapper owns the real transaction.

/** Query result surface shared by PGLite and its transaction objects. */
export interface PgliteQueryResult<T = unknown> {
  readonly rows: T[];
  readonly fields: ReadonlyArray<{
    readonly name: string;
    readonly dataTypeID: number;
  }>;
}

/** The subset of a PGLite transaction used by the workflow backend. */
export interface PgliteTransactionLike {
  query<T = unknown>(
    query: string,
    params?: unknown[]
  ): Promise<PgliteQueryResult<T>>;
  exec(query: string, options?: unknown): Promise<unknown>;
}

/** The subset of the PGLite instance the workflow backend needs. */
export interface PgliteLike {
  query<T = unknown>(
    query: string,
    params?: unknown[]
  ): Promise<PgliteQueryResult<T>>;
  exec(query: string, options?: unknown): Promise<unknown>;
  transaction<T>(
    callback: (tx: PgliteTransactionLike) => Promise<T>
  ): Promise<T>;
}

type Row = Record<string, unknown>;
type RowList = Row[];
type Exec = (text: string, values: readonly unknown[]) => Promise<RowList>;

interface Compiled {
  readonly text: string;
  readonly values: unknown[];
}

interface SqlExtras {
  readonly reserve?: () => Promise<ReservedClient>;
  readonly end?: () => Promise<void>;
}

/** The porsager-shaped client handed to `BackendPostgres`. */
export interface SqlClient {
  (
    strings: TemplateStringsArray | string | readonly unknown[],
    ...args: unknown[]
  ): unknown;
  json(value: unknown): unknown;
  unsafe(text: string, args?: readonly unknown[]): unknown;
  end(): Promise<void>;
  reserve?(): Promise<ReservedClient>;
}

/** A reserved connection: a full client plus `release()`. */
export interface ReservedClient extends SqlClient {
  release(): void;
}

class Query {
  constructor(
    readonly strings: readonly string[],
    readonly args: readonly unknown[],
    private readonly execute?: () => Promise<RowList>
  ) {}

  // Query fragments are awaitable by design (postgres.js queries are too).
  // oxlint-disable-next-line unicorn/no-thenable
  then(
    onFulfilled?: (rows: RowList) => unknown,
    onRejected?: (reason: unknown) => unknown
  ): Promise<unknown> {
    const run =
      this.execute === undefined
        ? Promise.reject(new Error("pglite: fragment cannot be awaited"))
        : this.execute();
    return run.then(onFulfilled, onRejected);
  }
}

class Identifier {
  constructor(readonly value: string) {}
}

class Parameter {
  constructor(readonly value: unknown) {}
}

class Builder {
  constructor(
    readonly first: unknown,
    readonly rest: readonly unknown[]
  ) {}
}

/** Quote an identifier; dotted names quote each segment (postgres.js). */
function escapeIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""').replace(/\./g, '"."')}"`;
}

/** postgres.js `toCamel`: `foo_bar` -> `fooBar`, first char untouched. */
function toCamel(value: string): string {
  let result = value.slice(0, 1);
  for (let index = 1; index < value.length; index += 1) {
    const char = value[index] as string;
    if (char === "_" && index < value.length - 1) {
      index += 1;
      result += (value[index] as string).toUpperCase();
    } else {
      result += char;
    }
  }
  return result;
}

const JSON_OIDS = new Set([114, 3802]);
const TIMESTAMP_OIDS = new Set([1114, 1184]);

function camelizeKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelizeKeys);
  if (value === null || typeof value !== "object") return value;
  const result: Row = {};
  for (const [key, item] of Object.entries(value)) {
    result[toCamel(key)] = camelizeKeys(item);
  }
  return result;
}

function transformValue(value: unknown, type: number): unknown {
  if (value === null || value === undefined) return value;
  if (TIMESTAMP_OIDS.has(type) && typeof value === "string") {
    return new Date(value);
  }
  if (JSON_OIDS.has(type) && typeof value === "object") {
    return camelizeKeys(value);
  }
  return value;
}

/** Project PGLite rows onto postgres.js's parsed result shape. */
function toRows(result: PgliteQueryResult): RowList {
  const names = result.fields.map((field) => field.name);
  const types = result.fields.map((field) => field.dataTypeID);
  return result.rows.map((raw) => {
    const input = raw as Row;
    const output: Row = {};
    for (let index = 0; index < names.length; index += 1) {
      const name = names[index] as string;
      output[toCamel(name)] = transformValue(input[name], types[index] ?? 0);
    }
    return output;
  });
}

function walk(
  strings: readonly string[],
  args: readonly unknown[],
  values: unknown[]
): string {
  let text = strings[0] ?? "";
  for (let index = 1; index < strings.length; index += 1) {
    text += render(args[index - 1], values) + (strings[index] ?? "");
  }
  return text;
}

function render(value: unknown, values: unknown[]): string {
  if (value instanceof Query) return walk(value.strings, value.args, values);
  if (value instanceof Identifier) return value.value;
  if (value instanceof Builder) return renderBuilder(value, values);
  if (value instanceof Parameter) return parameter(value.value, values, true);
  if (Array.isArray(value) && value.some((item) => item instanceof Query)) {
    return value.map((item) => render(item, values)).join(" ");
  }
  return parameter(value, values, false);
}

function renderBuilder(builder: Builder, values: unknown[]): string {
  const items = [builder.first, ...builder.rest].flat();
  return items
    .map((item) => {
      if (item instanceof Identifier) return item.value;
      if (item instanceof Query) return render(item, values);
      if (typeof item === "string") return escapeIdentifier(item);
      throw new Error("pglite: unsupported sql() helper value");
    })
    .join(",");
}

function parameter(value: unknown, values: unknown[], isJson: boolean): string {
  let serialized: unknown = value;
  if (isJson) {
    if (value === undefined) {
      throw new Error("pglite: undefined values are not allowed in SQL");
    }
    serialized = value === null ? null : JSON.stringify(value);
  } else if (value === undefined) {
    throw new Error("pglite: undefined values are not allowed in SQL");
  } else if (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  ) {
    // postgres.js's default serializer JSON-encodes plain objects.
    serialized = JSON.stringify(value);
  }
  values.push(serialized);
  return `$${String(values.length)}`;
}

function compile(
  strings: readonly string[],
  args: readonly unknown[]
): Compiled {
  const values: unknown[] = [];
  const text = walk(strings, args, values);
  return { text, values };
}

function createSql(execute: Exec, extras: SqlExtras = {}): SqlClient {
  const sql = ((
    strings: TemplateStringsArray | string | readonly unknown[],
    ...args: unknown[]
  ): unknown => {
    if (typeof strings === "string" && args.length === 0) {
      return new Identifier(escapeIdentifier(strings));
    }
    if (
      Array.isArray(strings) &&
      !Array.isArray((strings as { raw?: unknown }).raw)
    ) {
      return new Builder(strings, args);
    }
    const template = strings as unknown as readonly string[];
    return new Query(template, args, () => {
      const compiled = compile(template, args);
      return execute(compiled.text, compiled.values);
    });
  }) as SqlClient;
  sql.json = (value: unknown) => new Parameter(value);
  sql.unsafe = (text: string, args: readonly unknown[] = []) =>
    new Query([text], args, () => execute(text, args));
  sql.end = extras.end ?? (async () => undefined);
  if (extras.reserve !== undefined) sql.reserve = extras.reserve;
  return sql;
}

/**
 * Keep the backend's `connectionClosed` heuristic from misreading a step
 * error as a dead connection: only FATAL/PANIC severities (and errno) count
 * there, and with a single embedded connection nothing is ever closed.
 */
function normalizeTransactionError(error: unknown): Error {
  if (!(error instanceof Error)) return new Error(String(error));
  const wrapped = new Error(error.message, { cause: error });
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string") Object.assign(wrapped, { code });
  return wrapped;
}

const TRANSACTION_CONTROL = /^(BEGIN|COMMIT|ROLLBACK)\b/;

/**
 * Reserve the embedded connection by holding a PGLite transaction open until
 * `release()`. The backend's explicit transaction statements are absorbed:
 * PGLite's wrapper commits when the holder succeeds and rolls back when it
 * fails.
 */
function reservePglite(pglite: PgliteLike): Promise<ReservedClient> {
  return new Promise((resolve, reject) => {
    let settle!: { resolve: () => void; reject: (error: Error) => void };
    const held = new Promise<void>((resolveHeld, rejectHeld) => {
      settle = { resolve: resolveHeld, reject: rejectHeld };
    });
    let failure: Error | undefined;
    let released = false;
    let enteredFlag = false;
    const done = pglite.transaction(async (tx) => {
      enteredFlag = true;
      const execute: Exec = async (text, values) => {
        try {
          return toRows(await tx.query(text, [...values]));
        } catch (error) {
          failure = normalizeTransactionError(error);
          throw failure;
        }
      };
      const client = createSql(execute) as ReservedClient;
      const unsafe = client.unsafe;
      client.unsafe = (text: string, args: readonly unknown[] = []) => {
        if (args.length === 0 && TRANSACTION_CONTROL.test(text.trim())) {
          if (/^ROLLBACK/i.test(text.trim()) && failure === undefined) {
            failure = new Error("pglite: transaction rolled back");
          }
          return Promise.resolve([]);
        }
        return unsafe(text, args);
      };
      client.release = () => {
        if (released) return;
        released = true;
        if (failure === undefined) settle.resolve();
        else settle.reject(failure);
      };
      resolve(client);
      await held;
    });
    done.catch((error: unknown) => {
      if (!enteredFlag) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
      // After entering, failures belong to the caller's transaction code;
      // the next query on the embedded database reports a dead one anyway.
    });
  });
}

/** The SQL client the workflow backend uses over a PGLite instance. */
export function createPgliteSql(pglite: PgliteLike): SqlClient {
  return createSql(
    async (text, values) => toRows(await pglite.query(text, [...values])),
    { reserve: () => reservePglite(pglite) }
  );
}
