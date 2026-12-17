import { afterEach, describe, expect, test } from "bun:test";

import { runWithAfterResponse } from "@kwivajs/core";

import { defineJob } from "../job/definition";
import { dispatch, dispatchAfterResponse } from "../job/dispatch";
import { executeJobOnce } from "../job/execution";
import { createJobCipher, setJobCipher } from "./crypto";
import { getDefaultEngine, resetDefaultEngine } from "./default";
import { createMemoryQueue } from "./memory";
import {
  createMemoryOutboxStore,
  drainOutbox,
  enqueueOutbox,
  setOutboxStore,
} from "./outbox";

afterEach(() => {
  setJobCipher(undefined);
  resetDefaultEngine();
  setOutboxStore(createMemoryOutboxStore());
});

describe("job payload encryption", () => {
  test("cipher roundtrip rejects the wrong key", () => {
    const cipher = createJobCipher("secret-a");
    const envelope = cipher.encrypt({ email: "a@example.com" });
    expect(cipher.decrypt(envelope)).toEqual({ email: "a@example.com" });
    expect(() => createJobCipher("secret-b").decrypt(envelope)).toThrow();
  });

  test("encrypted jobs store ciphertext and execute transparently", async () => {
    const engine = createMemoryQueue();
    setJobCipher(createJobCipher("secret-a"));
    const seen: unknown[] = [];
    const SecretJob = defineJob<{ email: string }>({
      encrypted: true,
      handler: (input) => {
        seen.push(input);
      },
    });
    const id = await dispatch(
      SecretJob,
      { email: "a@example.com" },
      { engine }
    );
    const record = (await engine.due(Date.now()))[0];
    expect(record?.id).toBe(id);
    expect(JSON.stringify(record?.input)).not.toContain("a@example.com");
    await executeJobOnce(SecretJob, record?.input, {
      id: "run",
      queue: "default",
      attempt: 1,
    });
    expect(seen).toEqual([{ email: "a@example.com" }]);
  });

  test("refuses encrypted dispatch without a cipher", async () => {
    const EncryptedJob = defineJob({ encrypted: true, handler: () => {} });
    expect(dispatch(EncryptedJob, {})).rejects.toThrow("job cipher");
  });
});

describe("dispatchAfterResponse", () => {
  test("defers until the response scope drains", async () => {
    const engine = createMemoryQueue();
    const Job = defineJob({ handler: () => {} });
    await runWithAfterResponse(async () => {
      dispatchAfterResponse(Job, {}, { engine });
      expect(await engine.size()).toBe(0);
    });
    expect(await engine.size()).toBe(1);
  });
});

describe("transactional outbox", () => {
  test("persists, drains to the engine, and empties", async () => {
    const store = createMemoryOutboxStore();
    const engine = createMemoryQueue();
    const Job = defineJob<{ n: number }>({ handler: () => {} });
    const id = await enqueueOutbox(Job, { n: 1 }, { store });
    await enqueueOutbox(Job, { n: 2 }, { store });
    expect(store.size()).toBe(2);

    const result = await drainOutbox({ store, engine });
    expect(result).toEqual({ published: 2, remaining: 0 });
    expect(await engine.size()).toBe(2);
    expect((await engine.due(Date.now())).map((record) => record.id)).toContain(
      id
    );
    expect(store.size()).toBe(0);
  });

  test("rejects invalid input before writing", async () => {
    const store = createMemoryOutboxStore();
    const Job = defineJob<{ n: number }>({
      input: {
        "~standard": {
          version: 1,
          vendor: "test",
          validate: (value) =>
            typeof (value as { n?: unknown }).n === "number"
              ? { value }
              : { issues: [{ message: "n is required" }] },
        },
      },
      handler: () => {},
    });
    expect(enqueueOutbox(Job, {} as never, { store })).rejects.toThrow();
    expect(store.size()).toBe(0);
  });
});
