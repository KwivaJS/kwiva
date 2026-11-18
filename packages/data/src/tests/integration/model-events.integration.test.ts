// Model lifecycle event bridge — `onModelEvent` sees every hook with the
// registered model name (R2b Wave 2).

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { clearModelEventHandlers, onModelEvent } from "../../model/hooks";
import type { ModelEvent } from "../../model/hooks";
import { ALL_FIXTURES, Post } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

describe("model events", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_FIXTURES]);
  });
  beforeEach(truncateAll);
  afterEach(clearModelEventHandlers);
  afterAll(teardownTestDb);

  test("forwards create/update/delete hooks with the model name", async () => {
    const events: ModelEvent[] = [];
    const off = onModelEvent((event) => {
      events.push(event);
    });

    const post = await Post.create({ title: "Observed" } as never);
    const id = (post as unknown as { id: string }).id;
    await post.update({ title: "Changed" } as never);
    await post.delete();

    const hooks = events.map((event) => event.hook);
    expect(hooks).toContain("beforeCreate");
    expect(hooks).toContain("afterCreate");
    expect(hooks).toContain("beforeUpdate");
    expect(hooks).toContain("afterDelete");
    expect(events.every((event) => event.model === "Post")).toBe(true);
    expect(JSON.stringify(events)).toContain(id);

    off();
    events.length = 0;
    await Post.create({ title: "After unsubscribe" } as never);
    expect(events).toEqual([]);
  });
});
