import { describe, expect, test } from "bun:test";

import { KwivaError } from "../errors";
import {
  abort,
  abortIf,
  abortUnless,
  auth,
  blank,
  config,
  dataFill,
  dataForget,
  dataGet,
  dataHas,
  dataSet,
  dd,
  DumpError,
  dump,
  env,
  envString,
  filled,
  head,
  last,
  now,
  provideConfig,
  rescue,
  retry,
  tap,
  throwIf,
  throwUnless,
  today,
  transform,
  value,
  when,
  withValue,
} from "./index";
import { runWithAuth } from "../context/auth-als";

describe("predicates and control helpers", () => {
  test("blank matches Laravel semantics", () => {
    expect(blank(null)).toBe(true);
    expect(blank(undefined)).toBe(true);
    expect(blank("")).toBe(true);
    expect(blank("  ")).toBe(true);
    expect(blank([])).toBe(true);
    expect(blank(0)).toBe(false);
    expect(blank(false)).toBe(true);
    expect(blank({})).toBe(false);
    expect(filled("x")).toBe(true);
  });

  test("value/withValue/tap/transform/when", () => {
    expect(value(() => 42)).toBe(42);
    expect(value(7)).toBe(7);
    expect(withValue(2, (n) => n * 3)).toBe(6);
    const seen: number[] = [];
    expect(
      tap(5, (n) => {
        seen.push(n);
      })
    ).toBe(5);
    expect(seen).toEqual([5]);
    expect(transform(null, () => 1)).toBe(null);
    expect(transform(2, (n) => n * 2)).toBe(4);
    expect(
      when(
        true,
        () => "yes",
        () => "no"
      )
    ).toBe("yes");
    expect(
      when(
        false,
        () => "yes",
        () => "no"
      )
    ).toBe("no");
  });

  test("retry and rescue", async () => {
    let attempts = 0;
    const result = await retry(3, () => {
      attempts += 1;
      if (attempts < 3) throw new Error("flaky");
      return "ok";
    });
    expect(result).toBe("ok");
    expect(attempts).toBe(3);
    expect(
      rescue(() => {
        throw new Error("boom");
      }, "fallback")
    ).toBe("fallback");
    expect(
      await rescue(async () => {
        throw new Error("boom");
      }, 9)
    ).toBe(9);
  });

  test("throwIf / throwUnless", () => {
    expect(() => throwIf(false, new Error("x"))).not.toThrow();
    expect(() => throwIf(true, new Error("boom"))).toThrow("boom");
    expect(() => throwUnless(true, new Error("x"))).not.toThrow();
    expect(() => throwUnless(false, new Error("boom"))).toThrow("boom");
  });
});

describe("data helpers", () => {
  const data = {
    products: { desk: { price: 100, tags: ["wood", "oak"] } },
    items: [{ name: "a" }, { name: "b" }],
  };

  test("dataGet / dataHas dot paths and wildcards", () => {
    expect(dataGet(data, "products.desk.price")).toBe(100);
    expect(dataGet(data, "products.missing", 0)).toBe(0);
    expect(dataHas(data, "products.desk.price")).toBe(true);
    expect(dataHas(data, "products.desk.nope")).toBe(false);
    expect(dataGet(data, "items.*.name")).toEqual(["a", "b"]);
    expect(dataGet(data, "products.desk.tags.{last}")).toBe("oak");
  });

  test("dataSet / dataFill / dataForget", () => {
    const copy = structuredClone(data);
    dataSet(copy, "products.desk.price", 200);
    expect(dataGet(copy, "products.desk.price")).toBe(200);
    dataFill(copy, "products.desk.price", 999);
    expect(dataGet(copy, "products.desk.price")).toBe(200);
    dataFill(copy, "products.desk.new", "v");
    expect(dataGet(copy, "products.desk.new")).toBe("v");
    expect(dataForget(copy, "products.desk.price")).toBe(true);
    expect(dataGet(copy, "products.desk.price")).toBeNull();
  });

  test("head / last", () => {
    expect(head([1, 2])).toBe(1);
    expect(head([])).toBe(false);
    expect(last([1, 2])).toBe(2);
    expect(last([])).toBe(false);
  });
});

describe("ambient helpers", () => {
  test("env coercion", () => {
    const source = { A: "true", B: "false", C: "42", D: "empty" };
    expect(env("A", null, { source })).toBe(true);
    expect(env("B", null, { source })).toBe(false);
    expect(env("C", null, { source })).toBe(42);
    expect(env("D", null, { source })).toBe("");
    expect(env("MISSING", "default", { source })).toBe("default");
  });

  test("env keyed default: omitted/undefined -> undefined, null -> null", () => {
    const source = { NULL: "null" };
    expect(env("NOT_SET", undefined, { source })).toBeUndefined();
    expect(env("NOT_SET", null, { source })).toBe(null);
    expect(env("NULL", undefined, { source })).toBe(null);
    expect(env("NOT_SET", 0, { source })).toBe(0);
    expect(env("NOT_SET", false, { source })).toBe(false);
  });

  test("env() reads the whole record and envString stays raw", () => {
    const source = { NAME: "5", EMPTY: "", TRUE: "true" };
    expect(env({ source })).toBe(source);
    expect(env({ source: {} }).APP_NAME).toBeUndefined();
    expect(env({ source }).NAME || "fixed").toBe("5");
    expect(env({ source }).EMPTY || "fixed").toBe("fixed");
    expect(envString("NAME", "fixed", { source })).toBe("5");
    expect(envString("TRUE", "fixed", { source })).toBe("true");
    expect(envString("EMPTY", "fixed", { source })).toBe("");
    expect(envString("MISSING", "fixed", { source })).toBe("fixed");
  });

  test("config scope", () => {
    const app = { app: { port: 3000 }, logger: { level: "info" } };
    expect(config("app.port")).toBeUndefined();
    provideConfig(app as never, () => {
      expect(config("app.port")).toBe(3000);
      expect(config("missing", "fallback")).toBe("fallback");
      expect(config()).toBe(app);
    });
  });

  test("auth and request", () => {
    expect(auth().user).toBe(null);
    runWithAuth({ user: { id: "u1" } }, () => {
      expect(auth().user?.id).toBe("u1");
    });
  });

  test("now / today", () => {
    expect(now()).toBeInstanceOf(Date);
    expect(today().getHours()).toBe(0);
  });
});

describe("abort and dump helpers", () => {
  test("abort maps HTTP codes to KwivaError codes", () => {
    expect(() => abort(404, "gone")).toThrow(KwivaError);
    try {
      abort(403, "denied");
    } catch (error) {
      expect((error as KwivaError).code).toBe("FORBIDDEN");
      expect((error as KwivaError).message).toBe("denied");
    }
    expect(() => abortIf(false, 400)).not.toThrow();
    expect(() => abortIf(true, 400)).toThrow();
    expect(() => abortUnless(true, 400)).not.toThrow();
    expect(() => abortUnless(false, 400)).toThrow();
  });

  test("dump returns values; dd throws DumpError", () => {
    expect(dump(1, 2)).toEqual([1, 2]);
    expect(() => dd("x")).toThrow(DumpError);
    try {
      dd("x");
    } catch (error) {
      expect((error as DumpError).dumped).toEqual(["x"]);
      expect((error as DumpError).code).toBe("INTERNAL");
    }
  });
});
