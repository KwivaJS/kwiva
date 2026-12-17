import { afterAll, describe, expect, test } from "bun:test";

import { getTransport, resetTransport } from "@kwivajs/mail";
import { installResendTransport } from "@kwivajs/mail-resend";

interface Captured {
  readonly authorization: string | null;
  readonly path: string;
  readonly body: Record<string, unknown>;
}

/** Local stand-in for the Resend API: records one POST /emails. */
function fakeResend(): {
  baseUrl: string;
  captured: () => Captured | undefined;
  stop: () => void;
} {
  let captured: Captured | undefined;
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      captured = {
        authorization: request.headers.get("authorization"),
        path: url.pathname,
        body: (await request.json()) as Record<string, unknown>,
      };
      return Response.json({ id: "email-1" });
    },
  });
  return {
    baseUrl: `http://localhost:${server.port}`,
    captured: () => captured,
    stop: () => {
      server.stop(true);
    },
  };
}

const fake = fakeResend();

afterAll(() => {
  resetTransport();
  fake.stop();
});

describe("@kwivajs/mail-resend", () => {
  test("sends through the registered Resend transport", async () => {
    const uninstall = installResendTransport({
      apiKey: "re_test_key",
      from: "desk@example.com",
      baseUrl: fake.baseUrl,
    });
    try {
      expect(getTransport().name).toBe("resend");
      await getTransport().send({
        to: ["customer@example.com"],
        subject: "Ticket #1 updated",
        body: "We replied to your ticket.",
        html: "<p>We replied to your ticket.</p>",
      });
      const captured = fake.captured();
      expect(captured?.path).toBe("/emails");
      expect(captured?.authorization).toBe("Bearer re_test_key");
      expect(captured?.body).toMatchObject({
        from: "desk@example.com",
        to: ["customer@example.com"],
        subject: "Ticket #1 updated",
      });
    } finally {
      uninstall();
      resetTransport();
    }
  });

  test("a mailable From wins over the transport default", async () => {
    const uninstall = installResendTransport({
      apiKey: "re_test_key",
      from: "desk@example.com",
      baseUrl: fake.baseUrl,
    });
    try {
      await getTransport().send({
        to: ["customer@example.com"],
        subject: "Direct",
        body: "hello",
        from: "agent@example.com",
      });
      expect(fake.captured()?.body).toMatchObject({
        from: "agent@example.com",
      });
    } finally {
      uninstall();
      resetTransport();
    }
  });
});
