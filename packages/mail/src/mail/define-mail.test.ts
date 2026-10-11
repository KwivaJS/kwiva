// defineMail unit tests — dispatch via memory transport, template rendering.

import { describe, expect, test } from "bun:test";

import { KwivaError, ValidationError } from "@kwiva/core";

import { defineMail } from "./define-mail";
import {
  MemoryTransport,
  resetTransport,
  setTransport,
} from "../transports/transports";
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
});
