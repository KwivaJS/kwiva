// defineMail unit tests — dispatch via memory transport, template rendering.

import { describe, expect, test } from "bun:test";

import { KwivaError, ValidationError } from "@kwivajs/core";

import { defineMail } from "./define-mail";
import { getMailConfig, resetMailConfig, setMailConfig } from "./define-mail";
import {
  Attachment,
  MemoryTransport,
  resetTransport,
  setTransport,
} from "../transports/transports";
import {
  registerMailTransport,
  resetMailTransports,
} from "../transports/registry";
import { renderString } from "../templates/templates";

type User = {
  email: string;
};

type WelcomeData = {
  name: string;
};

describe("defineMail", () => {
  test("dispatches via the memory transport with to/subject/body", async () => {
    resetTransport();
    const memory = new MemoryTransport();
    setTransport(memory);

    const WelcomeMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Welcome to Kwiva",
      render: (data) => renderString("Hello {{ name }}!", data),
    });
    const sent = await WelcomeMail.to({ email: "ada@example.com" }).send({
      name: "Ada",
    });
    expect(sent.to).toEqual(["ada@example.com"]);
    expect(sent.subject).toBe("Welcome to Kwiva");
    expect(sent.body).toBe("Hello Ada!");
    expect(memory.sent).toHaveLength(1);
    expect(memory.sent[0]).toMatchObject({
      to: ["ada@example.com"],
      subject: "Welcome to Kwiva",
      body: "Hello Ada!",
    });
    resetTransport();
  });

  test("supports multiple recipients and derived subjects", async () => {
    const memory = new MemoryTransport();
    const InviteMail = defineMail<User, WelcomeData>({
      to: (user) => [user.email, "team@example.com"],
      subject: (data) => `Invite for ${data.name}`,
      render: (data) => `Hi ${data.name}`,
    });
    const sent = await InviteMail.to({ email: "ada@example.com" }).send(
      { name: "Ada" },
      memory
    );
    expect(sent.to).toEqual(["ada@example.com", "team@example.com"]);
    expect(sent.subject).toBe("Invite for Ada");
  });

  test("rejects empty recipients with a ValidationError", async () => {
    const memory = new MemoryTransport();
    const BrokenMail = defineMail<User, WelcomeData>({
      to: () => "",
      subject: "Hi",
      render: () => "body",
    });
    await expect(
      BrokenMail.to({ email: "ada@example.com" }).send({ name: "Ada" }, memory)
    ).rejects.toBeInstanceOf(ValidationError);
    expect(memory.sent).toHaveLength(0);
  });

  test("wraps transport failures as KwivaError without swallowing typed errors", async () => {
    const failing = {
      name: "failing",
      send: (): void => {
        throw new Error("smtp down");
      },
    };
    const WelcomeMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Hi",
      render: () => "body",
    });
    const err = await WelcomeMail.to({ email: "a@example.com" })
      .send({ name: "Ada" }, failing)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KwivaError);
    expect((err as KwivaError).code).toBe("INTERNAL");

    const typed = {
      name: "typed",
      send: (): void => {
        throw new ValidationError("nope");
      },
    };
    const typedErr = await WelcomeMail.to({ email: "a@example.com" })
      .send({ name: "Ada" }, typed)
      .catch((e: unknown) => e);
    expect(typedErr).toBeInstanceOf(ValidationError);
  });

  test("requires a transport when none is configured", async () => {
    resetTransport();
    const WelcomeMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Hi",
      render: () => "body",
    });
    await expect(
      WelcomeMail.to({ email: "a@example.com" }).send({ name: "Ada" })
    ).rejects.toThrow("No mail transport configured");
  });

  test("envelope carries from/cc/bcc/replyTo with named addresses", async () => {
    const memory = new MemoryTransport();
    const TeamMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      from: { address: "no-reply@example.com", name: "Kwiva" },
      cc: ["lead@example.com", { address: "cc@example.com", name: "CC" }],
      bcc: "audit@example.com",
      replyTo: "support@example.com",
      subject: "Hi",
      render: () => "body",
    });
    const sent = await TeamMail.to({ email: "ada@example.com" }).send(
      { name: "Ada" },
      memory
    );
    expect(sent.from).toBe("Kwiva <no-reply@example.com>");
    expect(sent.cc).toEqual(["lead@example.com", "CC <cc@example.com>"]);
    expect(sent.bcc).toEqual(["audit@example.com"]);
    expect(sent.replyTo).toBe("support@example.com");
  });

  test("tags and metadata travel on the message", async () => {
    const memory = new MemoryTransport();
    const TaggedMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Hi",
      render: () => "body",
      tags: ["welcome"],
      metadata: (data) => ({ name: data.name }),
    });
    const sent = await TaggedMail.to({ email: "a@example.com" }).send(
      { name: "Ada" },
      memory
    );
    expect(sent.tags).toEqual(["welcome"]);
    expect(sent.metadata).toEqual({ name: "Ada" });
  });

  test("html and text alternatives render from data", async () => {
    const memory = new MemoryTransport();
    const RichMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Hi",
      render: (data) => `Hello ${data.name}`,
      html: (data) => `<p>Hello ${data.name}</p>`,
      text: (data) => `Hello ${data.name} (text)`,
    });
    const sent = await RichMail.to({ email: "a@example.com" }).send(
      { name: "Ada" },
      memory
    );
    expect(sent.body).toBe("Hello Ada (text)");
    expect(sent.html).toBe("<p>Hello Ada</p>");
  });

  test("markdown renders to the HTML alternative", async () => {
    const memory = new MemoryTransport();
    const MarkdownMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Hi",
      render: (data) => `Hello ${data.name}`,
      markdown: "Hello **{{ name }}**!",
    });
    const sent = await MarkdownMail.to({ email: "a@example.com" }).send(
      { name: "Ada" },
      memory
    );
    expect(sent.body).toBe("Hello Ada");
    expect(sent.html).toContain("<strong>Ada</strong>");
  });

  test("attachments travel on the message", async () => {
    const memory = new MemoryTransport();
    const ReportMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Hi",
      render: () => "body",
      attachments: (data) => [
        Attachment.fromPath("/tmp/report.pdf"),
        Attachment.fromData(`name: ${data.name}`, "hello.txt", "text/plain"),
      ],
    });
    const sent = await ReportMail.to({ email: "a@example.com" }).send(
      { name: "Ada" },
      memory
    );
    expect(sent.attachments).toHaveLength(2);
    expect(sent.attachments?.[0]).toMatchObject({
      filename: "report.pdf",
      path: "/tmp/report.pdf",
    });
    expect(sent.attachments?.[1]?.filename).toBe("hello.txt");
    expect(sent.attachments?.[1]?.contentType).toBe("text/plain");
    const text = new TextDecoder().decode(sent.attachments?.[1]?.data);
    expect(text).toBe("name: Ada");
  });

  test("queue delivers in-process (declarative until M6)", async () => {
    const memory = new MemoryTransport();
    const QueuedMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Hi",
      render: (data) => `Hello ${data.name}`,
    });
    const sent = await QueuedMail.to({ email: "a@example.com" }).queue(
      { name: "Ada" },
      memory
    );
    expect(sent.subject).toBe("Hi");
    expect(memory.sent).toHaveLength(1);
  });

  test("later waits before delivering in-process", async () => {
    const memory = new MemoryTransport();
    const LaterMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Hi",
      render: () => "body",
    });
    const sent = await LaterMail.to({ email: "a@example.com" }).later(
      20,
      { name: "Ada" },
      memory
    );
    expect(sent.to).toEqual(["a@example.com"]);
    expect(memory.sent).toHaveLength(1);
  });

  test("MailConfig.from is the default sender", async () => {
    const memory = new MemoryTransport();
    resetMailConfig();
    setMailConfig({ transport: "memory", from: "app@example.com" });
    try {
      expect(getMailConfig()?.from).toBe("app@example.com");
      const PlainMail = defineMail<User, WelcomeData>({
        to: (user) => user.email,
        subject: "Hi",
        render: () => "body",
      });
      const sent = await PlainMail.to({ email: "a@example.com" }).send(
        { name: "Ada" },
        memory
      );
      expect(sent.from).toBe("app@example.com");
      const OverrideMail = defineMail<User, WelcomeData>({
        to: (user) => user.email,
        from: "other@example.com",
        subject: "Hi",
        render: () => "body",
      });
      const overridden = await OverrideMail.to({
        email: "a@example.com",
      }).send({ name: "Ada" }, memory);
      expect(overridden.from).toBe("other@example.com");
    } finally {
      resetMailConfig();
    }
  });

  test("selects the configured transport when none is passed", async () => {
    resetTransport();
    resetMailConfig();
    resetMailTransports();
    const sent: string[] = [];
    registerMailTransport({
      name: "configured",
      create: () => ({
        name: "configured",
        send: (message) => {
          sent.push(message.subject);
        },
      }),
    });
    setMailConfig({ transport: "configured" });
    try {
      const ConfiguredMail = defineMail<User, WelcomeData>({
        to: (user) => user.email,
        subject: "Hi",
        render: () => "body",
      });
      const message = await ConfiguredMail.to({
        email: "a@example.com",
      }).send({ name: "Ada" });
      expect(message.subject).toBe("Hi");
      expect(sent).toEqual(["Hi"]);
    } finally {
      resetMailConfig();
      resetTransport();
      resetMailTransports();
    }
  });

  test("subjects are stripped of CR/LF", async () => {
    const memory = new MemoryTransport();
    const HeaderMail = defineMail<User, WelcomeData>({
      to: (user) => user.email,
      subject: "Hi\r\nBcc: evil@example.com",
      render: () => "body",
    });
    const sent = await HeaderMail.to({ email: "a@example.com" }).send(
      { name: "Ada" },
      memory
    );
    expect(sent.subject).toBe("Hi Bcc: evil@example.com");
    expect(sent.subject).not.toContain("\n");
    expect(sent.subject).not.toContain("\r");
  });
});
