import { describe, expect, test } from "bun:test";

import { Collection, collect } from "./index";

const people = [
  { name: "Ada", age: 36, role: "dev", city: "London" },
  { name: "Grace", age: 45, role: "dev", city: "New York" },
  { name: "Linus", age: 55, role: "ops", city: "London" },
];

describe("Collection factories and terminals", () => {
  test("collect and Collection.of accept iterables, maps and objects", () => {
    expect(collect([1, 2]).all()).toEqual([1, 2]);
    expect(collect(new Map<string, number>([["a", 1]])).all()).toEqual([1]);
    expect(collect({ a: 1, b: 2 }).all()).toEqual([1, 2]);
    expect(Collection.times(3, (n) => n * 2).all()).toEqual([0, 2, 4]);
    expect(Collection.range(1, 3).all()).toEqual([1, 2, 3]);
    expect(Collection.fromJson("[1,2]").all()).toEqual([1, 2]);
  });

  test("first/last/after/before and empty semantics", () => {
    const c = collect(people);
    expect(c.first()?.name).toBe("Ada");
    expect(c.last()?.name).toBe("Linus");
    expect(c.after(people[0])?.name).toBe("Grace");
    expect(c.before(people[0])).toBe(null);
    expect(collect([]).first()).toBe(null);
    expect(collect([]).last()).toBe(null);
    expect(c.firstWhere("role", "ops")?.name).toBe("Linus");
    expect(c.firstWhere("age", ">", 40)?.name).toBe("Grace");
    expect(c.firstOrFail()).toBe(people[0]!);
    expect(() => collect([]).firstOrFail()).toThrow();
  });

  test("sole and hasMany/hasSole", () => {
    expect(collect(people).sole((p) => p.role === "ops").name).toBe("Linus");
    expect(collect(people).hasSole((p) => p.role === "ops")).toBe(true);
    expect(collect(people).hasMany((p) => p.role === "dev")).toBe(true);
    expect(() => collect(people).sole()).toThrow();
  });
});

describe("Collection filtering and reshaping", () => {
  test("where family", () => {
    expect(collect(people).where("city", "London").size).toBe(2);
    expect(collect(people).where("age", ">=", 45).size).toBe(2);
    expect(collect(people).whereIn("name", ["Ada", "Linus"]).size).toBe(2);
    expect(collect(people).whereNotIn("name", ["Ada"]).size).toBe(2);
    expect(collect([{ a: null }, { a: 0 }]).whereNull("a").size).toBe(1);
    expect(collect([{ a: null }, { a: 0 }]).whereNotNull("a").size).toBe(1);
  });

  test("groupBy/keyBy/pluck/countBy", () => {
    const grouped = collect(people).groupBy("role");
    expect(grouped.get("dev")?.length).toBe(2);
    expect(collect(people).keyBy("name").get("Ada")?.age).toBe(36);
    expect(collect(people).pluck("name").get(0)).toBe("Ada");
    expect(collect(people).pluck("name", "role").get("dev")).toBe("Grace");
    expect(collect(people).countBy("city").get("London")).toBe(2);
  });

  test("partition/chunk/split/sliding/nth", () => {
    const [devs, ops] = collect(people).partition((p) => p.role === "dev");
    expect(devs.length).toBe(2);
    expect(ops.length).toBe(1);
    expect(
      collect([1, 2, 3, 4, 5])
        .chunk(2)
        .map((c) => c.all())
    ).toEqual([[1, 2], [3, 4], [5]]);
    expect(
      collect([1, 2, 3, 4, 5])
        .split(2)
        .map((c) => c.size)
    ).toEqual([3, 2]);
    expect(
      collect([1, 2, 3, 4, 5])
        .splitIn(2)
        .map((c) => c.size)
    ).toEqual([2, 3]);
    expect(
      collect([1, 2, 3, 4])
        .sliding(2, 2)
        .map((c) => c.all())
    ).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect(collect([1, 2, 3, 4, 5]).nth(2, 1).all()).toEqual([2, 4]);
  });

  test("take/skip windows", () => {
    expect(
      collect([1, 2, 3, 4])
        .takeWhile((n) => n < 3)
        .all()
    ).toEqual([1, 2]);
    expect(
      collect([1, 2, 3, 4])
        .skipWhile((n) => n < 3)
        .all()
    ).toEqual([3, 4]);
    expect(
      collect([1, 2, 3, 4])
        .takeUntil((n) => n === 3)
        .all()
    ).toEqual([1, 2]);
    expect(
      collect([1, 2, 3, 4])
        .skipUntil((n) => n === 3)
        .all()
    ).toEqual([3, 4]);
  });

  test("set operations", () => {
    const nums = collect([1, 2, 3, 4]);
    expect(nums.diff([2, 4]).all()).toEqual([1, 3]);
    expect(nums.intersect([2, 4]).all()).toEqual([2, 4]);
    expect(nums.union([3, 5], (n) => n).all()).toEqual([1, 2, 3, 4, 5]);
    expect(nums.unique((n) => n % 2).all()).toEqual([1, 2]);
    expect(nums.only([2, 4], (n) => n).all()).toEqual([2, 4]);
    expect(nums.except([2, 4], (n) => n).all()).toEqual([1, 3]);
  });

  test("sortBy / sortByDesc", () => {
    expect(
      collect(people)
        .sortBy("age")
        .all()
        .map((p) => p.age)
    ).toEqual([36, 45, 55]);
    expect(
      collect(people)
        .sortByDesc("age")
        .all()
        .map((p) => p.age)
    ).toEqual([55, 45, 36]);
  });
});

describe("Collection aggregation and flow", () => {
  test("numeric aggregates", () => {
    const ages = collect(people);
    expect(ages.sum("age")).toBe(136);
    expect(ages.avg("age")).toBeCloseTo(45.33, 1);
    expect(ages.min("age")?.age).toBe(36);
    expect(ages.max("age")?.age).toBe(55);
    expect(ages.median("age")).toBe(45);
    expect(ages.mode("city")).toEqual(["London"]);
    expect(collect([1, 1, 2]).mode()).toEqual([1]);
    expect(collect([]).avg()).toBe(null);
  });

  test("dot/undot/collapse/flip/pad", () => {
    expect(collect({ a: { b: 1 } }).dot()).toEqual({ "a.b": 1 });
    expect(collect([{ "a.b": 1 }]).undot()).toEqual({ a: { b: 1 } });
    expect(
      collect([[1, 2], [3]])
        .collapse()
        .all()
    ).toEqual([1, 2, 3]);
    expect(collect({ a: "x" }).flip()).toEqual({ x: "a" });
    expect(collect([1]).pad(3, 0).all()).toEqual([1, 0, 0]);
    expect(collect([1]).pad(-3, 0).all()).toEqual([0, 0, 1]);
  });

  test("tap/pipe/pipeThrough/when", () => {
    const c = collect([1, 2]);
    const seen: unknown[] = [];
    expect(c.tap((items) => seen.push(items)).all()).toEqual([1, 2]);
    expect(c.pipe((items) => items.length)).toBe(2);
    expect(c.pipeThrough([(items) => [...items, 3]]).all()).toEqual([1, 2, 3]);
    expect(c.when(true, (col) => col.size)).toBe(2);
    expect(c.unless(false, (col) => col.size)).toBe(2);
    expect(
      c.whenEmpty(
        () => "empty",
        () => "full"
      )
    ).toBe("full");
  });

  test("random returns collection for count > 1", () => {
    expect(collect([1, 2, 3]).random(2)).toHaveLength(2);
  });
});
