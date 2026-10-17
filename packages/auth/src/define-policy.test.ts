// definePolicy — can/cannot over resource-scoped rules.
//
// Absent users reach the rule (Laravel `?User`): guest-aware rules decide.

import { describe, expect, test } from "bun:test";

import { resetDefaultRegistry, registerPolicies } from "./policy-registry";
import { runWithAuth } from "@kwiva/core";
import type { User } from "@kwiva/core";

import { can, cannot, definePolicy, splitAbility } from "./define-policy";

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

  test("denies by default: unknown actions", () => {
    expect(can(PostPolicy, ADA, "publish", POST)).toBe(false);
    expect(cannot(PostPolicy, ADA, "publish", POST)).toBe(true);
  });

  test("absent users reach the rule (guest-aware rules decide)", () => {
    // `view` ignores the user → guests pass.
    expect(can(PostPolicy, null, "view", POST)).toBe(true);
    expect(can(PostPolicy, undefined, "view", POST)).toBe(true);
    // `manage` dereferences the user → throws → fail closed.
    expect(can(PostPolicy, null, "manage", POST)).toBe(false);
    const guestAware = definePolicy({
      view: (user: User | null) => user === null || user.id === "ada",
    });
    expect(can(guestAware, null, "view", POST)).toBe(true);
    expect(can(guestAware, GRACE, "view", POST)).toBe(false);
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

  test("before short-circuits; null falls through", () => {
    const AdminBypass = definePolicy(
      { manage: () => false },
      { before: (user) => ((user as User)?.id === "root" ? true : null) }
    );
    expect(can(AdminBypass, { id: "root" }, "manage", POST)).toBe(true);
    expect(can(AdminBypass, ADA, "manage", POST)).toBe(false);
    const DenyAll = definePolicy(
      { manage: () => true },
      { before: () => false }
    );
    expect(can(DenyAll, ADA, "manage", POST)).toBe(false);
  });

  test("throwing before resolves to false", () => {
    const Broken = definePolicy(
      { manage: () => true },
      {
        before: () => {
          throw new Error("boom");
        },
      }
    );
    expect(can(Broken, ADA, "manage", POST)).toBe(false);
  });

  test("the `before` key is reserved (never an ability)", () => {
    expect(can(PostPolicy, ADA, "before", POST)).toBe(false);
  });

  test("policies are frozen", () => {
    expect(Object.isFrozen(PostPolicy)).toBe(true);
  });

  test("splitAbility parses {resource}.{action}", () => {
    expect(splitAbility("posts.update")).toEqual({
      segment: "posts",
      action: "update",
    });
    expect(() => splitAbility("posts")).toThrow(TypeError);
  });

  test("ambient can resolves policy + user from scope", () => {
    resetDefaultRegistry();
    registerPolicies({ posts: PostPolicy });
    try {
      expect(runWithAuth({ user: ADA }, () => can("posts.update", POST))).toBe(
        false
      );
      expect(runWithAuth({ user: ADA }, () => can("posts.view", POST))).toBe(
        true
      );
      expect(runWithAuth({ user: null }, () => can("posts.view", POST))).toBe(
        true
      );
      // Unknown segment → false; no scope → default registry, null user.
      expect(runWithAuth({ user: ADA }, () => can("nope.view", POST))).toBe(
        false
      );
      expect(can("posts.view", POST)).toBe(true);
      expect(cannot("posts.view", POST)).toBe(false);
    } finally {
      resetDefaultRegistry();
    }
  });
});
