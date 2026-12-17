// file-schema — multipart file validation helpers (schemas + form accessors).

import { describe, expect, test } from "bun:test";

import { ValidationError } from "@kwivajs/core";
import * as v from "valibot";

import { file, files, formFile, formFiles } from "./file-schema";

function upload(name = "photo.png", type = "image/png", size = 8): File {
  return new File([new Uint8Array(size)], name, { type });
}

/** Parse and return the issue messages (empty when the value passed). */
function messagesOf(
  schema: v.GenericSchema<unknown>,
  value: unknown
): string[] {
  const result = v.safeParse(schema, value);
  return result.success ? [] : result.issues.map((issue) => issue.message);
}

describe("file", () => {
  test("accepts a File matching every constraint", () => {
    const schema = file({
      mime: ["image/png"],
      maxBytes: 16,
      extensions: ["png"],
    });
    const parsed = v.safeParse(schema, upload());
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.output).toBeInstanceOf(File);
  });

  test("accepts any File when no options are given", () => {
    const schema = file();
    expect(
      v.safeParse(schema, upload("notes.txt", "text/plain", 1024)).success
    ).toBe(true);
  });

  test("rejects non-File values, naming the received value", () => {
    const messages = messagesOf(file(), "not-a-file");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("Expected a File");
    expect(messages[0]).toContain('string "not-a-file"');
  });

  test("rejects a MIME type outside the allowlist", () => {
    const messages = messagesOf(
      file({ mime: ["image/png"] }),
      upload("notes.txt", "text/plain")
    );
    expect(messages[0]).toContain('expected one of "image/png"');
    expect(messages[0]).toContain('received "text/plain');
  });

  test("ignores MIME parameters when matching", () => {
    // Bun's File normalizes text types to `text/plain;charset=utf-8`.
    const schema = file({ mime: ["text/plain"] });
    expect(v.safeParse(schema, upload("notes.txt", "text/plain")).success).toBe(
      true
    );
  });

  test("rejects a file larger than maxBytes", () => {
    const messages = messagesOf(
      file({ maxBytes: 16 }),
      upload("photo.png", "image/png", 32)
    );
    expect(messages[0]).toContain("at most 16 bytes");
    expect(messages[0]).toContain("received 32 bytes");
  });

  test("rejects a filename extension outside the allowlist", () => {
    const messages = messagesOf(
      file({ extensions: ["png", ".jpg"] }),
      upload("notes.txt", "text/plain")
    );
    expect(messages[0]).toContain('expected one of ".png", ".jpg"');
    expect(messages[0]).toContain('received ".txt"');
  });

  test("reports (none) for a filename without an extension", () => {
    const messages = messagesOf(
      file({ extensions: ["png"] }),
      upload("README")
    );
    expect(messages[0]).toContain('"(none)"');
  });

  test("matches extensions case-insensitively, including multi-dot", () => {
    const schema = file({ extensions: ["tar.gz"] });
    expect(
      v.safeParse(schema, upload("archive.TAR.GZ", "application/gzip")).success
    ).toBe(true);
    expect(
      v.safeParse(schema, upload("archive.zip", "application/zip")).success
    ).toBe(false);
  });

  test("composes inside an object schema", () => {
    const schema = v.object({ avatar: file({ mime: ["image/png"] }) });
    expect(v.safeParse(schema, { avatar: upload() }).success).toBe(true);
    expect(
      v.safeParse(schema, { avatar: upload("a.jpg", "image/jpeg") }).success
    ).toBe(false);
  });

  test("rejects invalid options at construction", () => {
    expect(() => file({ maxBytes: -1 })).toThrow(ValidationError);
    expect(() => file({ mime: [] })).toThrow(ValidationError);
    expect(() => file({ extensions: [" "] })).toThrow(ValidationError);
  });
});

describe("files", () => {
  test("accepts an array within bounds", () => {
    const schema = files({ maxBytes: 16, min: 1, max: 2 });
    const parsed = v.safeParse(schema, [upload(), upload("b.png")]);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.output).toHaveLength(2);
  });

  test("rejects fewer files than min", () => {
    const messages = messagesOf(files({ min: 2 }), [upload()]);
    expect(messages[0]).toContain("expected at least 2");
    expect(messages[0]).toContain("received 1");
  });

  test("rejects more files than max", () => {
    const messages = messagesOf(files({ max: 1 }), [upload(), upload("b.png")]);
    expect(messages[0]).toContain("expected at most 1");
    expect(messages[0]).toContain("received 2");
  });

  test("validates each item against the file constraints", () => {
    const messages = messagesOf(files({ mime: ["image/png"] }), [
      upload(),
      upload("b.gif", "image/gif"),
    ]);
    expect(
      messages.some((message) => message.includes('received "image/gif"'))
    ).toBe(true);
  });

  test("rejects a non-array value", () => {
    const messages = messagesOf(files(), upload());
    expect(messages[0]).toContain("Expected Array");
  });

  test("rejects invalid bounds at construction", () => {
    expect(() => files({ min: 2, max: 1 })).toThrow(ValidationError);
    expect(() => files({ min: -1 })).toThrow(ValidationError);
  });
});

describe("formFile / formFiles", () => {
  test("reads a File from FormData", () => {
    const form = new FormData();
    form.set("avatar", upload());
    const found = formFile(form, "avatar");
    expect(found).toBeInstanceOf(File);
    expect(found.name).toBe("photo.png");
  });

  test("reads a File from a plain record", () => {
    const avatar = upload();
    expect(formFile({ avatar }, "avatar")).toBe(avatar);
  });

  test("throws a ValidationError when the field is missing", () => {
    const form = new FormData();
    expect(() => formFile(form, "avatar")).toThrow(
      /Missing file field "avatar"/
    );
    try {
      formFile(form, "avatar");
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).fields).toEqual({
        avatar: ["Required"],
      });
    }
  });

  test("throws when the field is not a File", () => {
    expect(() => formFile({ avatar: "nope" }, "avatar")).toThrow(
      /Invalid file field "avatar": expected a File; received string "nope"/
    );
    expect(() => formFile({ avatar: 42 }, "avatar")).toThrow(ValidationError);
  });

  test("formFile points arrays at formFiles", () => {
    expect(() => formFile({ avatar: [upload()] }, "avatar")).toThrow(
      /use formFiles/
    );
  });

  test("formFile rejects repeated FormData entries", () => {
    const form = new FormData();
    form.append("avatar", upload());
    form.append("avatar", upload("b.png"));
    expect(() => formFile(form, "avatar")).toThrow(/use formFiles/);
  });

  test("formFiles reads a single File as a one-item array", () => {
    expect(formFiles({ avatar: upload() }, "avatar")).toHaveLength(1);
  });

  test("formFiles reads arrays and repeated FormData entries", () => {
    const a = upload();
    const b = upload("b.png");
    expect(formFiles({ avatar: [a, b] }, "avatar")).toEqual([a, b]);
    const form = new FormData();
    form.append("avatar", a);
    form.append("avatar", b);
    expect(formFiles(form, "avatar")).toEqual([a, b]);
  });

  test("formFiles throws on a non-File entry", () => {
    expect(() => formFiles({ avatar: [upload(), "text"] }, "avatar")).toThrow(
      /expected a File at index 1; received string "text"/
    );
  });
});
