// The shared precedence: before hook -> policy rule -> ability map -> deny.

import { describe, expect, test } from "bun:test";

import type { User } from "@kwivajs/core";

import { definePolicy } from "./define-policy";
import {
  decide,
  evaluate,
  type AbilitySource,
  type AuthorizationDecision,
} from "./precedence";

const ADA: User = { id: "ada" };
const ROOT: User = { id: "root" };

interface Post {
  authorId: string;
}

const POST: Post = { authorId: "ada" };

function abilities(...granted: string[]): AbilitySource {
  return { allows: (ability) => granted.includes(ability) };
}

const PostPolicy = definePolicy<Post>({
  update: (user, post) => user.id === post.authorId,
  view: () => true,
  delete: () => false,
});

const BypassPolicy = definePolicy<Post>(
  { update: () => false },
  { before: (user) => (user?.id === "root" ? true : null) }
);

const VetoPolicy = definePolicy<Post>(
  { update: () => true },
  { before: () => false }
);

const NullBeforePolicy = definePolicy<Post>(
  { update: () => true },
  { before: () => null }
);

const BrokenBefore = definePolicy<Post>(
  { update: () => true },
  {
    before: () => {
      throw new Error("boom");
    },
  }
);

const BrokenRule = definePolicy<Post>({
  update: () => {
    throw new Error("boom");
  },
});

const LooseRule = definePolicy<Post>({
  update: () => "yes" as unknown as boolean,
});

interface Row {
  name: string;
  run: () => AuthorizationDecision;
  expected: AuthorizationDecision;
}

const ALLOW = (source: AuthorizationDecision["source"]) => ({
  allowed: true,
  source,
});
const DENY = (source: AuthorizationDecision["source"] = "deny") => ({
  allowed: false,
  source,
});

const matrix: Row[] = [
  {
    name: "no policy and no ability map denies",
    run: () => decide({ ability: "posts.update", user: ADA, resource: POST }),
    expected: DENY(),
  },
  {
    name: "no policy falls through to a granted ability",
    run: () =>
      decide({
        ability: "posts.publish",
        user: ADA,
        abilities: abilities("posts.publish"),
      }),
    expected: ALLOW("ability"),
  },
  {
    name: "no policy and an ungranted ability denies",
    run: () =>
      decide({
        ability: "posts.publish",
        user: ADA,
        abilities: abilities("posts.delete"),
      }),
    expected: DENY(),
  },
  {
    name: "a rule that allows wins over an ungranted ability",
    run: () =>
      decide({
        ability: "posts.view",
        user: ADA,
        policy: PostPolicy,
        abilities: abilities("posts.publish"),
        resource: POST,
      }),
    expected: ALLOW("policy"),
  },
  {
    name: "a rule that denies wins over a granted ability",
    run: () =>
      decide({
        ability: "posts.delete",
        user: ADA,
        policy: PostPolicy,
        abilities: abilities("posts.delete"),
        resource: POST,
      }),
    expected: DENY("policy"),
  },
  {
    name: "a missing rule falls through to the ability map",
    run: () =>
      decide({
        ability: "posts.publish",
        user: ADA,
        policy: PostPolicy,
        abilities: abilities("posts.publish"),
        resource: POST,
      }),
    expected: ALLOW("ability"),
  },
  {
    name: "a missing rule and no ability denies",
    run: () =>
      decide({
        ability: "posts.archive",
        user: ADA,
        policy: PostPolicy,
        resource: POST,
      }),
    expected: DENY(),
  },
  {
    name: "before true overrides a denying rule and ability",
    run: () =>
      decide({
        ability: "posts.update",
        user: ROOT,
        policy: BypassPolicy,
        abilities: abilities(),
        resource: POST,
      }),
    expected: ALLOW("before"),
  },
  {
    name: "before false overrides an allowing rule and ability",
    run: () =>
      decide({
        ability: "posts.update",
        user: ADA,
        policy: VetoPolicy,
        abilities: abilities("posts.update"),
        resource: POST,
      }),
    expected: DENY("before"),
  },
  {
    name: "before null falls through to the rule",
    run: () =>
      decide({
        ability: "posts.update",
        user: ADA,
        policy: NullBeforePolicy,
        resource: POST,
      }),
    expected: ALLOW("policy"),
  },
  {
    name: "a throwing before hook denies",
    run: () =>
      decide({
        ability: "posts.update",
        user: ADA,
        policy: BrokenBefore,
        resource: POST,
      }),
    expected: DENY("before"),
  },
  {
    name: "a throwing rule denies",
    run: () =>
      decide({
        ability: "posts.update",
        user: ADA,
        policy: BrokenRule,
        resource: POST,
      }),
    expected: DENY("policy"),
  },
  {
    name: "a non-boolean rule result denies",
    run: () =>
      decide({
        ability: "posts.update",
        user: ADA,
        policy: LooseRule,
        resource: POST,
      }),
    expected: DENY("policy"),
  },
  {
    name: "the before key is reserved (never an ability)",
    run: () =>
      decide({
        ability: "posts.before",
        user: ADA,
        policy: PostPolicy,
        abilities: abilities("posts.before"),
        resource: POST,
      }),
    expected: DENY(),
  },
  {
    name: "a throwing ability source denies",
    run: () =>
      decide({
        ability: "posts.publish",
        user: ADA,
        abilities: {
          allows: () => {
            throw new Error("boom");
          },
        },
      }),
    expected: DENY(),
  },
];

describe("decide: precedence matrix", () => {
  for (const row of matrix) {
    test(row.name, () => {
      expect(row.run()).toEqual(row.expected);
    });
  }

  test("evaluate is the boolean form of decide", () => {
    expect(
      evaluate({
        ability: "posts.update",
        user: ADA,
        policy: PostPolicy,
        resource: POST,
      })
    ).toBe(true);
    expect(
      evaluate({ ability: "posts.update", user: ROOT, resource: POST })
    ).toBe(false);
  });
});
