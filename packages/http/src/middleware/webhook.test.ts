// Webhooks and raw body: outbound signing, inbound verification, retry seam,
// wire-byte capture and the size cap (W4-04, ADR-0145).

import { describe, expect, test } from "bun:test";
import { createAppContext, createLogger } from "@kwivajs/core";

import { defineController } from "../controller/define-controller";
import { rawBody, rawBodyText } from "./raw-body";
import {
  verifyWebhook,
  verifyWebhookBytes,
  webhook,
  type WebhookRequest,
} from "./webhook";
import { bootApp } from "../server/boot";
import { createServer } from "../server/server";

const SECRET = "w4-webhook-secret";
const NOW = 1_700_000_000_000;

function appContext() {
  return createAppContext(
    {} as never,
    {},
    {},
    {},
    {},
    createLogger({ level: "error" })
  );
}

function serve() {
  const controller = defineController({
    routes: (api) => {
      api.post("/hooks/raw", {
        middleware: [rawBody()],
        handler: (ctx) => ({
          raw: rawBodyText(ctx),
          parsed: ctx.body,
        }),
      });
      api.post("/hooks/verify", {
        middleware: [rawBody()],
        handler: async (ctx) => ({
          valid: await verifyWebhook(ctx, {
            secret: SECRET,
            now: () => NOW,
          }),
        }),
      });
      api.post("/hooks/capped", {
        middleware: [rawBody({ maxBytes: 8 })],
        handler: () => "never",
      });
      api.post("/hooks/plain", (ctx) => ctx.body);
    },
  });
  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx: appContext(),
    controllers: [{ name: "WebhookController", controller }],
  });
  return server;
}

const post = (
  path: string,
  body: string,
  headers: Record<string, string> = {}
) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });

describe("outbound webhook", () => {
  test("signs the body and carries event/id/timestamp headers", async () => {
    const sent: WebhookRequest[] = [];
    const result = await webhook(
      "https://example.com/hook",
      { hello: "world" },
      {
        secret: SECRET,
        event: "order.created",
        id: "evt_1",
        timestamp: 1_700_000_000,
        dispatcher: (request) => {
          sent.push(request);
          return { ok: true, status: 200 };
        },
      }
    );
    expect(result).toEqual({ ok: true, status: 200 });
    const request = sent[0]!;
    expect(request.method).toBe("POST");
    expect(request.headers["x-kwiva-event"]).toBe("order.created");
    expect(request.headers["x-kwiva-id"]).toBe("evt_1");
    expect(request.headers["x-kwiva-timestamp"]).toBe("1700000000");
    expect(request.headers["x-kwiva-signature"]).toMatch(
      /^sha256=[0-9a-f]{64}$/
    );
    expect(
      await verifyWebhookBytes(request.body, request.headers, {
        secret: SECRET,
        now: () => NOW,
      })
    ).toBe(true);
  });

  test("the dispatcher seam can report a failed delivery (retry lives there)", async () => {
    const result = await webhook(
      "https://example.com/hook",
      {},
      {
        secret: SECRET,
        event: "ping",
        dispatcher: () => ({ ok: false, status: 503 }),
      }
    );
    expect(result).toEqual({ ok: false, status: 503 });
  });

  test("tampering or a stale timestamp fails verification", async () => {
    let request: WebhookRequest | undefined;
    await webhook(
      "https://example.com/hook",
      { amount: 1 },
      {
        secret: SECRET,
        event: "ping",
        timestamp: 1_700_000_000,
        dispatcher: (sent) => {
          request = sent;
          return { ok: true, status: 200 };
        },
      }
    );
    expect(
      await verifyWebhookBytes(request!.body, request!.headers, {
        secret: SECRET,
        now: () => NOW,
      })
    ).toBe(true);
    expect(
      await verifyWebhookBytes('{"amount":2}', request!.headers, {
        secret: SECRET,
        now: () => NOW,
      })
    ).toBe(false);
    expect(
      await verifyWebhookBytes(request!.body, request!.headers, {
        secret: SECRET,
        now: () => NOW + 10 * 60 * 1000,
      })
    ).toBe(false);
  });
});

describe("raw body", () => {
  test("exposes the exact wire bytes while JSON parsing still works", async () => {
    const server = serve();
    const wire = ' {"a": 1, "b": 2} ';
    const res = await server.handle(post("/hooks/raw", wire));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      raw: wire,
      parsed: { a: 1, b: 2 },
    });
  });

  test("ordinary JSON routes are unchanged (no capture middleware)", async () => {
    const server = serve();
    const res = await server.handle(post("/hooks/plain", '{"a":1}'));
    expect(await res.json()).toEqual({ a: 1 });
  });

  test("verifies an inbound webhook over the raw bytes", async () => {
    let sent: WebhookRequest | undefined;
    await webhook(
      "https://example.com/hook",
      { amount: 1 },
      {
        secret: SECRET,
        event: "ping",
        timestamp: Math.floor(NOW / 1000),
        dispatcher: (request) => {
          sent = request;
          return { ok: true, status: 200 };
        },
      }
    );
    const server = serve();
    const headers = sent!.headers as Record<string, string>;
    const valid = await server.handle(
      post("/hooks/verify", sent!.body, headers)
    );
    expect(await valid.json()).toEqual({ valid: true });

    const tampered = await server.handle(
      post("/hooks/verify", '{"amount":2}', headers)
    );
    expect(await tampered.json()).toEqual({ valid: false });
  });

  test("enforces the capture size cap with 413", async () => {
    const server = serve();
    const res = await server.handle(post("/hooks/capped", '{"amount":1}'));
    expect(res.status).toBe(413);
  });
});
