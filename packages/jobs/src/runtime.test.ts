import { describe, expect, test } from "bun:test";

import { getDefaultEngine, getJobCipher, getOutboxStore } from "./queue";
import { createJobRuntime } from "./runtime";

describe("createJobRuntime", () => {
  test("installs owned seams and restores the previous ones on dispose", () => {
    const beforeEngine = getDefaultEngine();
    const beforeOutbox = getOutboxStore();
    const beforeCipher = getJobCipher();
    const runtime = createJobRuntime({ cipherKey: "test-key" });
    runtime.install();
    expect(getDefaultEngine()).toBe(runtime.engine);
    expect(getOutboxStore()).toBe(runtime.outboxStore);
    expect(getJobCipher()).toBe(runtime.cipher);
    runtime.dispose();
    expect(getDefaultEngine()).toBe(beforeEngine);
    expect(getOutboxStore()).toBe(beforeOutbox);
    expect(getJobCipher()).toBe(beforeCipher);
  });
});
