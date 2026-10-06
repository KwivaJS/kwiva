// defineFactory — deterministic test-data generation
// (10-database.md#factories). Factories produce random-but-deterministic rows;
// `sequence` counters reset per test via `resetSequences()`.

import type { FieldsRecord, InputOf } from "../model/define-model";
import type { InstanceRow } from "../query/instance";

export interface FactoryApi {
  sequence<T>(fn: (n: number) => T): T;
  lorem(paragraphs?: number): string;
  date(from?: Date, to?: Date): Date;
  uuid(): string;
  pick<T>(list: readonly T[]): T;
  integer(min?: number, max?: number): number;
  boolean(): boolean;
}

const sequences = new Map<string, number>();

/** Reset sequence counters (tests). */
export function resetSequences(): void {
  sequences.clear();
}

function next(key: string): number {
  const n = (sequences.get(key) ?? 0) + 1;
  sequences.set(key, n);
  return n;
}

const WORDS = (
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt " +
  "ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris"
).split(" ");

export function makeFactoryApi(salt: string): FactoryApi {
  return {
    sequence: <T>(fn: (n: number) => T) => fn(next(`${salt}:seq`)),
    lorem: (paragraphs = 1) => {
      const start = next(`${salt}:lorem`) * 7;
      const words: string[] = [];
      for (let p = 0; p < paragraphs; p++) {
        const slice: string[] = [];
        for (let i = 0; i < 24; i++)
          slice.push(WORDS[(start + p * 24 + i) % WORDS.length] as string);
        const sentence = slice.join(" ");
        words.push(sentence.charAt(0).toUpperCase() + sentence.slice(1) + ".");
      }
      return words.join("\n\n");
    },
    date: (
      from = new Date("2020-01-01T00:00:00Z"),
      to = new Date("2030-01-01T00:00:00Z")
    ) => {
      const n = next(`${salt}:date`);
      const span = to.getTime() - from.getTime();
      return new Date(from.getTime() + ((n * 86400000) % span));
    },
    uuid: () => crypto.randomUUID(),
    pick: <T>(list: readonly T[]): T => {
      if (list.length === 0) throw new Error("pick() of empty list");
      return list[next(`${salt}:pick`) % list.length] as T;
    },
    integer: (min = 0, max = 100) => {
      const n = next(`${salt}:int`);
      return min + (n % (max - min + 1));
    },
    boolean: () => next(`${salt}:bool`) % 2 === 0,
  };
}

export interface Factory<F extends FieldsRecord> {
  make(overrides?: Partial<InputOf<F>>): Promise<InstanceRow<F>>;
  makeMany(
    count: number,
    overrides?: Partial<InputOf<F>>
  ): Promise<Array<InstanceRow<F>>>;
  create(overrides?: Partial<InputOf<F>>): Promise<InstanceRow<F>>;
  createMany(
    count: number,
    overrides?: Partial<InputOf<F>>
  ): Promise<Array<InstanceRow<F>>>;
}

/** Minimal model surface factories need (avoids `Model` invariance). */
export interface FactoryModel<F extends FieldsRecord> {
  create(input: Partial<InputOf<F>>): Promise<InstanceRow<F>>;
  new (data?: Partial<InputOf<F>>): InstanceRow<F>;
}

/** Define a factory for a model (const name is the identity). */
export function defineFactory<F extends FieldsRecord>(
  model: FactoryModel<F>,
  generator: (f: FactoryApi) => Partial<InputOf<F>>
): Factory<F> {
  const api = makeFactoryApi("factory");
  const build = (overrides: Partial<InputOf<F>> = {}): Partial<InputOf<F>> => ({
    ...(generator(api) as Partial<InputOf<F>>),
    ...overrides,
  });
  return {
    make: async (overrides = {}) => {
      const instance = new model(build(overrides));
      return instance as InstanceRow<F>;
    },
    makeMany: async (count, overrides = {}) => {
      const out: Array<InstanceRow<F>> = [];
      for (let i = 0; i < count; i++)
        out.push(new model(build(overrides)) as InstanceRow<F>);
      return out;
    },
    create: async (overrides = {}) => model.create(build(overrides)),
    createMany: async (count, overrides = {}) => {
      const out: Array<InstanceRow<F>> = [];
      for (let i = 0; i < count; i++)
        out.push(await model.create(build(overrides)));
      return out;
    },
  };
}
