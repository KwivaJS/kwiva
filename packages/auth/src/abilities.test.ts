// authorize + whereCan — enforcement helpers.

import { describe, expect, test } from "bun:test";

import { ForbiddenError, runWithAuth, type User } from "@kwiva/core";

import { authorize, authorizeGate, whereCan } from "./abilities";
import { defineGate } from "./define-gate";
import { definePolicy } from "./define-policy";
import { registerPolicies, resetDefaultRegistry } from "./policy-registry";

interface Post {
  id: string;
  authorId: string;
}

const PostPolicy = definePolicy({
  update: (user: User, post: Post) => user.id === post.authorId,
  view: () => true,
});

const ADA: User = { id: "ada" };
const GRACE: User = { id: "grace" };
const P1: Post = { id: "p1", authorId: "ada" };
const P2: Post = { id: "p2", authorId: "grace" };
const POSTS: Post[] = [P1, P2];

describe("authorize", () => {
  test("explicit form throws ForbiddenError on denial", () => {
    expect(() => authorize(PostPolicy, ADA, "update", P1)).not.toThrow();
    expect(() => authorize(PostPolicy, GRACE, "update", P1)).toThrow(
      ForbiddenError
    );
    expect(() => authorize(PostPolicy, ADA, "nope", P1)).toThrow(
      "missing ability"
    );
  });

  test("ambient form resolves from scope + default registry", () => {
    resetDefaultRegistry();
    registerPolicies({ posts: PostPolicy });
    try {
      expect(() =>
        runWithAuth({ user: ADA }, () => authorize("posts.update", P1))
      ).not.toThrow();
      expect(() =>
        runWithAuth({ user: GRACE }, () => authorize("posts.update", P1))
      ).toThrow(ForbiddenError);
      expect(() =>
        runWithAuth({ user: ADA }, () => authorize("nope.view", P1))
      ).toThrow(ForbiddenError);
    } finally {
      resetDefaultRegistry();
    }
  });
});

describe("authorizeGate", () => {
  test("throws unless the gate passes", () => {
    const onlyAda = defineGate((user) => (user as User)?.id === "ada");
    expect(() => authorizeGate(onlyAda, ADA)).not.toThrow();
    expect(() => authorizeGate(onlyAda, GRACE)).toThrow(ForbiddenError);
  });
});

describe("whereCan", () => {
  test("explicit form filters rows", () => {
    expect(whereCan(PostPolicy, ADA, "update", POSTS)).toEqual([P1]);
    expect(whereCan(PostPolicy, GRACE, "update", POSTS)).toEqual([P2]);
    expect(whereCan(PostPolicy, GRACE, "view", POSTS)).toEqual(POSTS);
    expect(whereCan(PostPolicy, null, "update", POSTS)).toEqual([]);
  });

  test("ambient form filters rows from scope", () => {
    resetDefaultRegistry();
    registerPolicies({ posts: PostPolicy });
    try {
      expect(
        runWithAuth({ user: ADA }, () => whereCan("posts.update", POSTS))
      ).toEqual([P1]);
      expect(
        runWithAuth({ user: ADA }, () => whereCan("nope.update", POSTS))
      ).toEqual([]);
    } finally {
      resetDefaultRegistry();
    }
  });
});
