import { afterAll, afterEach, describe, expect, test } from "bun:test";

import {
  createTransportFromConfig,
  getTransport,
  resetMailConfig,
  resetTransport,
  setMailConfig,
  setTransport,
} from "@kwivajs/mail";
import { ResendTransport } from "@kwivajs/mail-resend";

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

afterEach(() => {
  resetMailConfig();
  resetTransport();
});

afterAll(() => {
  fake.stop();
});

describe("@kwivajs/mail-resend", () => {
  test("sends through the Resend transport", async () => {
    const transport = new ResendTransport({
      apiKey: "re_test_key",
      from: "desk@example.com",
      baseUrl: fake.baseUrl,
    });
    setTransport(transport);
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
  });

  test("a mailable From wins over the transport default", async () => {
    const transport = new ResendTransport({
      apiKey: "re_test_key",
      from: "desk@example.com",
      baseUrl: fake.baseUrl,
    });
    await transport.send({
      to: ["customer@example.com"],
      subject: "Direct",
      body: "hello",
      from: "agent@example.com",
    });
    expect(fake.captured()?.body).toMatchObject({
      from: "agent@example.com",
    });
  });

  test("mail.transport: resend selects it from config", () => {
    const previous = process.env["RESEND_API_KEY"];
    process.env["RESEND_API_KEY"] = "re_test_key";
    try {
      setMailConfig({
        transport: "resend",
        from: "desk@example.com",
        env: { apiKey: "RESEND_API_KEY" },
      });
      expect(createTransportFromConfig()?.name).toBe("resend");
    } finally {
      if (previous === undefined) delete process.env["RESEND_API_KEY"];
      else process.env["RESEND_API_KEY"] = previous;
    }
  });
});
