# Factory conventions (`defineX`)

> The contract every factory follows, and the generator pairing.

## 1. The contract

```ts
interface Definition<K extends string, P> {
  readonly kind: K; // discriminated tag
  readonly name?: string;
  readonly [brand]: P; // phantom type payload (compile-time only)
}

function defineThing(options: ThingOptions): ThingDefinition;
```

Rules:

1. **Pure.** No IO, no globals, no server, no connection. May allocate a record.
2. **Plain data.** Returned object is inspectable and serializable except for
   functions intentionally carried (handlers, hooks).
3. **Branded.** The return type carries its payload so later consumers infer
   input/output without casts.
4. **Discriminated.** `kind` lets discovery and assembly distinguish units
   without importing the owning package.
5. **Identity.** For discovered units the exported const name is the identity.
   An explicit `name` is allowed where identity must survive a rename
   (durable workflows) and is documented.
6. **Composable.** Options accept other definitions (middleware, contracts,
   models) rather than strings.
7. **No registration side effect.** Declaring does not add anything to a global
   registry. Discovery or `defineApp` does that.
8. **Paired with a generator.** Every app-facing factory has a `make:` command
   that emits the same shape a developer would write.

## 2. The generator pairing

The catalog rule (Definition of Done): a factory ships with

- the runtime factory,
- the `make:<kind>` generator,
- a stub template,
- a docs entry,
- a type test.

The generator writes into the default folder, respects `--module`, refuses to
overwrite without `--force`, and supports stub overrides. The CLI already has 38
generators; the greenfield rule is that the _catalog_ is the source of truth for
which factories exist.

## 3. Current conformance (Verified)

| Factory            | Pure | Branded | Const identity         | Generator              |
| ------------------ | ---- | ------- | ---------------------- | ---------------------- |
| `defineApp`        | yes  | n/a     | n/a                    | scaffold (`kwiva new`) |
| `defineModule`     | yes  | n/a     | name explicit          | `make:module`          |
| `defineController` | yes  | yes     | yes                    | `make:controller`      |
| `defineModel`      | yes  | yes     | yes (bind)             | `make:model`           |
| `defineJob`        | yes  | yes     | yes                    | `make:job`             |
| `defineEvent`      | yes  | yes     | yes                    | `make:event`           |
| `definePage`       | yes  | partial | yes                    | `make:page`            |
| `defineWorkflow`   | yes  | yes     | **no** (explicit name) | `make:workflow`        |
| `defineService`    | yes  | partial | name bound manually    | `make:service`         |
| `defineConfig`     | yes  | n/a     | n/a                    | `make:config`          |

Panel's 18 descriptor factories and ui-kit's components are not catalog units in
the same sense and are treated separately.

## 4. Anti-patterns

- A factory that boots, connects, or registers globally.
- Returning a class instance with hidden state.
- Requiring a string token instead of a typed definition.
- Two factories for one concept (`defineRoute` vs route options are fine;
  `defineConfig` that validates in one place and not another is not).
- A factory without a generator, or a generator for something that is not a
  factory.
- Overloading a factory with unrelated responsibilities.

## 5. Evaluation template

```
Factory:        defineX
Purpose:        ...
Input:          ...
Returns:        ...
Type flow:      ...
Runtime cost:   ...
Generator:      make:x
Test plan:      ...
Open questions: ...
```
