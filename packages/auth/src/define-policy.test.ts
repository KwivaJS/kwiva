// definePolicy — can/cannot over resource-scoped rules.

import { describe, expect, test } from "bun:test";

import type { User } from "@kwiva/core";

import { can, cannot, definePolicy } from "./define-policy";

interface Post {
  authorId: string;
}

const PostPolicy = definePolicy({
  manage: (user: User, post: Post) => user.id === post.authorId,
  view: () => true,
});

const ADA: User = { id: "ada" };
const GRACE: User = { id: "grace" };
const POST: Post = { authorId: "ada" };

describe("definePolicy", () => {
  test("can checks the named rule", () => {
    expect(can(PostPolicy, ADA, "manage", POST)).toBe(true);
    expect(can(PostPolicy, GRACE, "manage", POST)).toBe(false);
    expect(can(PostPolicy, GRACE, "view", POST)).toBe(true);
  });

  test("cannot inverts can", () => {
    expect(cannot(PostPolicy, ADA, "manage", POST)).toBe(false);
    expect(cannot(PostPolicy, GRACE, "manage", POST)).toBe(true);
  });

  test("denies by default: unknown actions and absent users", () => {
    expect(can(PostPolicy, ADA, "publish", POST)).toBe(false);
    expect(cannot(PostPolicy, ADA, "publish", POST)).toBe(true);
    expect(can(PostPolicy, null, "view", POST)).toBe(false);
    expect(can(PostPolicy, undefined, "view", POST)).toBe(false);
  });

  test("throwing rules resolve to false (fail closed)", () => {
    const BrokenPolicy = definePolicy({
      read: () => {
        throw new Error("boom");
      },
    });
    expect(can(BrokenPolicy, ADA, "read", POST)).toBe(false);
    expect(cannot(BrokenPolicy, ADA, "read", POST)).toBe(true);
  });

  test("policies are frozen", () => {
    expect(Object.isFrozen(PostPolicy)).toBe(true);
  });
});
