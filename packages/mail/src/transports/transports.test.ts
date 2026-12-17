// transport unit tests — memory capture, console logging, default registry.

import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwivajs/core";

import {
  ConsoleTransport,
  MemoryTransport,
  formatAddress,
  getTransport,
  resetTransport,
  setTransport,
} from "./transports";

describe("transports", () => {
  test("memory transport records to/subject/body and clears", () => {
    const memory = new MemoryTransport();
    memory.send({ to: ["a@example.com"], subject: "Hi", body: "<p>Hi</p>" });
    expect(memory.sent).toHaveLength(1);
    const msg = memory.sent[0];
    expect(msg?.to).toEqual(["a@example.com"]);
    expect(msg?.subject).toBe("Hi");
    expect(msg?.body).toBe("<p>Hi</p>");
    memory.clear();
    expect(memory.sent).toHaveLength(0);
  });

  test("console transport logs without throwing", () => {
    const lines: string[] = [];
    const consoleTransport = new ConsoleTransport({
      info: (message: string) => {
        lines.push(message);
      },
      warn: () => {},
      error: () => {},
      child: () => {
        throw new Error("unused");
      },
    });
    consoleTransport.send({
      to: ["a@example.com"],
      subject: "Hi",
      body: "Hello",
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("a@example.com");
  });

  test("default transport registry requires explicit configuration", () => {
    resetTransport();
    expect(() => getTransport()).toThrow(KwivaError);
    const memory = new MemoryTransport();
    setTransport(memory);
    expect(getTransport()).toBe(memory);
    resetTransport();
  });

  test("formatAddress quotes display names and strips CR/LF", () => {
    expect(
      formatAddress({ address: "john@example.com", name: "Doe, John" })
    ).toBe('"Doe, John" <john@example.com>');
    expect(
      formatAddress({ address: "john@example.com", name: 'He said "hi"' })
    ).toBe('"He said \\"hi\\"" <john@example.com>');
    expect(formatAddress("a@example.com\r\nBcc: evil@example.com")).toBe(
      "a@example.com Bcc: evil@example.com"
    );
    expect(
      formatAddress({ address: "a@example.com\n", name: "Ada\r\nLovelace" })
    ).toBe("Ada Lovelace <a@example.com>");
  });
});
