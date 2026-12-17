# Authorization

> Policies, gates and abilities. One model, one check, one precedence.

## 1. Concepts

| Concept      | Definition                                   | Example           |
| ------------ | -------------------------------------------- | ----------------- |
| **Policy**   | Rules for one resource type across actions   | `PostPolicy`      |
| **Gate**     | A one-off ability check                      | `accessAdmin`     |
| **Ability**  | A string permission attached to roles/tokens | `posts.publish`   |
| **Resource** | The object being acted on                    | a `Post` instance |

## 2. Definition

```ts
export const PostPolicy = definePolicy({
  viewAny: () => true,
  view: (user, post) => post.published || post.authorId === user.id,
  update: (user, post) => user.id === post.authorId,
  delete: (user, post) => user.id === post.authorId || user.isAdmin,
  before: (user) => (user.isAdmin ? true : undefined), // override hook
});

export const accessAdmin = defineGate((user) => user.roles.includes("admin"));
```

- Rules return `boolean`, and `before` may return `true`/`false`/`undefined`.
- A missing rule denies.
- Policies are discovered like other units.

## 3. Checking

```ts
can("posts.update", post); // ability + resource
cannot("posts.delete", post);
authorize(PostPolicy, user, "update", post); // throws Forbidden
```

One precedence implementation:

```
policy.before?  →  explicit policy rule  →  ability/role map  →  deny
```

This precedence must exist in exactly one function shared by HTTP, MCP and panel.

## 4. Where checks run

| Location                                  | Check                                |
| ----------------------------------------- | ------------------------------------ |
| Route option `permission: "posts.create"` | ability only                         |
| Contract `authorize(ctx, user)`           | arbitrary                            |
| Middleware                                | identity / role gates                |
| MCP tool `ability`                        | ability                              |
| Panel row action                          | row-level policy                     |
| Service method                            | business rule (last line of defense) |

The HTTP pipeline order: middleware (identity) → model binding → contract
authorize → route permission → handler. The WebSocket handshake uses the same
order (currently it does not; that is a defect).

## 5. Roles and abilities

Better Auth's permission model is the source of role/ability data; Kwiva wraps it:

- A role is a set of abilities.
- A user or token carries roles; abilities are computed once per request.
- Tenant-scoped roles are part of the scope.
- Checks are synchronous after scope resolution; async policy rules are allowed but flagged.

## 6. The core seam

`@kwivajs/core` defines `PermissionChecker { can(ctx, ability): boolean | Promise<boolean> }`
and `AppContext.permissions`. `@kwivajs/auth` installs it at boot. HTTP depends only
on the seam, never on auth.

## 7. Row-level authorization

- `authorizeRow` in panel descriptors and resource scopes.
- ORM queries apply tenant/soft-delete scopes automatically; policy filters are explicit (`whereCan`).
- A list endpoint must authorize each row or prove the query is filtered by the same predicate.

## 8. Testing

- Policy unit tests: table of (user, resource, action) → expected.
- Integration: route returns 403 for unauthorized, 404 for hidden resources where appropriate.
- The same test suite runs against HTTP, MCP and panel to prove one precedence.

## 9. Rules

- Deny by default.
- Never trust client-side checks.
- No policy logic duplicated in three places.
- No engine types in policy signatures.
- No `ctx.services` lookup inside a policy.

## 10. Open questions

- **Q-AU1.** 403 vs 404 for unauthorized resources? (Recommend 404 when existence is sensitive, 403 otherwise, per route option.)
- **Q-AU2.** Are policies registered globally or per module? (Per module, exported like providers.)
