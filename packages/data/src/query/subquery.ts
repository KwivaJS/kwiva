// SubQuery — the documented `where(f, op, q => ...)` shape.

import type { SubSelect, WhereNode } from "./compiler";

export class SubQuery {
  private selects: Array<{ field: string; raw: boolean }> = [];
  private table = "";
  private wheres: WhereNode[] = [];
  private orderBys: Array<{
    field: string;
    dir: "asc" | "desc";
    raw: boolean;
  }> = [];
  private limitValue?: number;

  select(...refs: Array<(f: Record<string, string>) => string>): this {
    const proxy = new Proxy({}, { get: (_, p) => p as string }) as Record<
      string,
      string
    >;
    for (const ref of refs) this.selects.push({ field: ref(proxy), raw: true });
    return this;
  }

  from(table: string): this {
    this.table = table;
    return this;
  }

  where(field: string, value: unknown): this;
  where(field: string, op: string, value: unknown): this;
  where(field: string, opOrValue: unknown, value?: unknown): this {
    if (value === undefined)
      this.wheres.push({
        kind: "basic",
        field,
        op: "=",
        value: opOrValue,
        raw: true,
      });
    else
      this.wheres.push({
        kind: "basic",
        field,
        op: opOrValue as string,
        value,
        raw: true,
      });
    return this;
  }

  orderBy(field: string, dir: "asc" | "desc" = "asc"): this {
    this.orderBys.push({ field, dir, raw: true });
    return this;
  }

  limit(n: number): this {
    this.limitValue = n;
    return this;
  }

  toSubSelect(): SubSelect {
    return {
      table: this.table,
      selects: this.selects,
      wheres: this.wheres,
      orderBys: this.orderBys,
      limitValue: this.limitValue,
    };
  }
}
