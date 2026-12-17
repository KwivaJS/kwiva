import { describe, expect, test } from "bun:test";

import { createMemoryCollection } from "../persistence/collection";
import {
  createNotificationService,
  shouldNotify,
  type PanelNotificationEvent,
} from "./index";

const event: PanelNotificationEvent = {
  userId: "u1",
  kind: "mention",
  title: "You were mentioned",
  body: "In a comment",
  channels: ["toast", "mail", "digest"],
};

describe("Panel notifications", () => {
  test("preferences gate each channel independently", () => {
    expect(shouldNotify(event, {})).toEqual(["toast", "mail", "digest"]);
    expect(shouldNotify(event, { "mention.mail": false })).toEqual([
      "toast",
      "digest",
    ]);
    expect(shouldNotify({ kind: "mention" }, {})).toEqual([]);
  });

  test("notify stores the center row and sends installed channels", async () => {
    const sent: string[] = [];
    const store = createMemoryCollection();
    const service = createNotificationService({
      store,
      channels: {
        toast: { send: () => sent.push("toast") },
        mail: { send: () => sent.push("mail") },
      },
    });
    expect(await service.notify(event)).toEqual(["toast", "mail"]);
    expect(sent).toEqual(["toast", "mail"]);
    const rows = await store.list({ userId: "u1" });
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({
      kind: "mention",
      title: "You were mentioned",
    });
  });

  test("a channel without an adapter is skipped, not invented", async () => {
    const service = createNotificationService({
      channels: { toast: { send: () => undefined } },
    });
    expect(await service.notify(event)).toEqual(["toast"]);
  });

  test("digest channels are deferred when a digest cadence is set", async () => {
    const sent: string[] = [];
    const service = createNotificationService({
      digest: "daily",
      channels: { digest: { send: () => sent.push("digest") } },
    });
    expect(await service.notify(event)).toEqual(["digest"]);
    expect(sent).toEqual([]);
  });
});
