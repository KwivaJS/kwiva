// Wave 1 integration proof: health units discovered from the app definition
// are mounted as routes, and the boot seam installs the notification delivery
// context. Kept in @kwivajs/testing because it is the one package that may
// depend on every runtime package (ADR-0024).

import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineApp } from "@kwivajs/core";
import { defineHealthCheck } from "@kwivajs/http";
import {
  assertSentOn,
  defineNotification,
  fakeNotifications,
  getNotificationDeliveryContext,
  notify,
  restoreNotifications,
} from "@kwivajs/notifications";

import { bootAppFromRoot } from "./boot-app-root";

const ReadyCheck = defineHealthCheck(async () => ({
  ok: true,
  detail: "ready",
}));

const DatabaseNotification = defineNotification({
  channels: ["database"],
  database: (data) => ({ type: "test", payload: JSON.stringify(data) }),
});

describe("framework parity boot", () => {
  test("mounts health routes and installs the notification context", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-parity-"));
    const booted = await bootAppFromRoot({
      root,
      app: defineApp({
        name: "parity",
        health: [ReadyCheck],
        notifications: [DatabaseNotification],
      }),
      configureDb: false,
    });
    try {
      const live = await booted.server.handle(
        new Request("http://localhost/health/live")
      );
      expect(live?.status).toBe(200);

      const ready = await booted.server.handle(
        new Request("http://localhost/health/ready")
      );
      expect(ready?.status).toBe(200);
      expect(await ready?.json()).toMatchObject({ status: "ok" });

      expect(booted.registry.health).toHaveLength(1);
      expect(getNotificationDeliveryContext().jobs).toBeDefined();

      fakeNotifications();
      await notify({ id: "user-1" }, DatabaseNotification, { id: "n-1" });
      assertSentOn("database");
    } finally {
      restoreNotifications();
      await booted.shutdown();
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});
