# Application examples

> Complete, consistent examples of the proposed API. All import only `@kwivajs/*`.
> Each example is self-contained; shared config is noted where reused.

## 1. Minimal HTTP server

```
src/config/server.ts
src/app/http/controllers/hello.ts
bootstrap/app.ts
```

```ts
// src/config/server.ts
import { defineConfig } from "@kwivajs/core";
export default defineConfig({ port: 3000 });

// src/app/http/controllers/hello.ts
import { defineController } from "@kwivajs/http";

export const HelloController = defineController({
  routes: (api) => {
    api.get("/", { name: "home", handler: (ctx) => ctx.text("Hello Kwiva") });
  },
});

// bootstrap/app.ts
import { defineApp } from "@kwivajs/core";
export default defineApp({ name: "hello" });
```

Discovered automatically; `kwiva dev` serves it.

## 2. JSON API

```ts
import { defineController } from "@kwivajs/http";

interface Todo {
  id: string;
  title: string;
  done: boolean;
}
const todos: Todo[] = [];

export const TodoController = defineController({
  prefix: "/todos",
  routes: (api) => {
    api.get("/", { name: "todos.index", handler: (ctx) => ctx.json(todos) });
    api.post("/", {
      name: "todos.store",
      handler: (ctx) => {
        const todo = {
          id: crypto.randomUUID(),
          done: false,
          ...(ctx.body as Omit<Todo, "id" | "done">),
        };
        todos.push(todo);
        return ctx.json(todo, { status: 201 });
      },
    });
  },
});
```

## 3. Validated API

```ts
import { defineController, v } from "@kwivajs/http";

const CreateTodo = v.object({
  title: v.pipe(v.string(), v.minLength(1)),
  done: v.optional(v.boolean(), false),
});

export const TodoController = defineController({
  prefix: "/todos",
  routes: (api) => {
    api.post("/", {
      name: "todos.store",
      input: { body: CreateTodo },
      handler: (ctx) =>
        ctx.json(
          { id: crypto.randomUUID(), ...ctx.input.body },
          { status: 201 }
        ),
    });
  },
});
```

## 4. Controller-based application

```ts
// src/app/services/todo-service.ts
import { defineService } from "@kwivajs/core";

export const TodoService = defineService({
  use: () => ({
    list: () => Todo.query().orderBy("id").get(),
    find: (id: string) => Todo.findOrFail(id),
    create: (input: { title: string }) => Todo.create(input),
  }),
});
```

```ts
// src/app/http/controllers/todo.ts
import { defineController } from "@kwivajs/http";
import { loadService } from "@kwivajs/core";
import { TodoService } from "../../services/todo-service.ts";

export const TodoController = defineController({
  prefix: "/todos",
  routes: (api) => {
    api.get("/", {
      name: "todos.index",
      handler: async (ctx) => ctx.json(await loadService(TodoService).list()),
    });
    api.get("/:id", {
      name: "todos.show",
      handler: async (ctx) =>
        ctx.json(await loadService(TodoService).find(ctx.params.id)),
    });
  },
});
```

## 5. Service-oriented application

```ts
export const CheckoutService = defineService({
  inject: { db: Database, payments: PaymentGateway, mail: Mailer },
  use: ({ payments, mail }) => ({
    async checkout(cartId: string) {
      const cart = await Cart.findOrFail(cartId);
      const receipt = await payments.charge(cart.total);
      await mail.send(ReceiptMail, { cart, receipt });
      return receipt;
    },
  }),
});
```

## 6. Application with dependency injection

```ts
// src/app/providers.ts
import { defineProvider } from "@kwivajs/core";

export const Clock = defineProvider({
  lifetime: "request",
  use: () => ({ now: () => Date.now() }),
});

export const Stripe = defineProvider({
  lifetime: "singleton",
  inject: { config: ConfigToken },
  use: ({ config }) => createStripe(config.stripe.secret),
  dispose: (stripe) => stripe.close(),
});
```

```ts
export const OrderService = defineService({
  inject: { clock: Clock, stripe: Stripe },
  use: ({ clock, stripe }) => ({
    async pay(orderId: string) {
      const order = await Order.findOrFail(orderId);
      return stripe.charge(order.total, { at: clock.now() });
    },
  }),
});
```

Testing:

```ts
const app = await createTestApp(Root, {
  replace: [
    { token: Stripe, with: fakeStripe },
    { token: Clock, with: frozenClock },
  ],
});
```

## 7. Modular application

```
src/modules/
  billing/
    module.ts
    services/invoice.ts
    http/controllers/invoice.ts
    config.ts
  catalog/
    module.ts
    models/product.ts
```

```ts
// src/modules/billing/module.ts
import { defineModule } from "@kwivajs/core";
import { DatabaseModule } from "../database/module.ts";

export const BillingModule = defineModule("billing", {
  imports: [DatabaseModule],
  providers: [InvoiceService],
  exports: [InvoiceService],
  controllers: [InvoiceController],
  config: { currency: v.optional(v.string(), "usd") },
});

// bootstrap/app.ts
export default defineApp({
  name: "shop",
  modules: [BillingModule, CatalogModule],
});
```

## 8. Database-backed application

```ts
// src/app/models/post.ts
import { defineModel } from "@kwivajs/data";

export const Post = defineModel(
  "post",
  (f) => ({
    id: f.id(),
    title: f.string(),
    body: f.text(),
    publishedAt: f.dateTime().nullable(),
    author: f.belongsTo(() => User),
    comments: f.hasMany(() => Comment),
  }),
  { timestamps: true, softDelete: true, search: { fields: ["title", "body"] } }
);
```

```ts
// src/app/http/controllers/post.ts
export const PostController = defineController({
  prefix: "/posts",
  routes: (api) => {
    api.get("/", {
      name: "posts.index",
      handler: async (ctx) =>
        ctx.json(
          await Post.query()
            .where("publishedAt", "!=", null)
            .with("author")
            .orderBy("publishedAt", "desc")
            .paginate(Number(ctx.query.page ?? 1), 20)
        ),
    });
    api.get("/:id", {
      name: "posts.show",
      handler: async (ctx) => ctx.json(await Post.findOrFail(ctx.params.id)),
    });
  },
});
```

Migrations:

```bash
kwiva make:migration create_posts
kwiva migrate
kwiva migrate:generate   # real diff against models
```

## 9. Application with authentication

```ts
// src/config/auth.ts
import { defineConfig } from "@kwivajs/core";
import { emailPassword, oauth } from "@kwivajs/auth";

export default defineConfig({
  providers: [emailPassword(), oauth("github")],
  session: { cookie: "kwiva_session", sameSite: "lax" },
});
```

```ts
// src/app/policies/post-policy.ts
import { definePolicy } from "@kwivajs/auth";

export const PostPolicy = definePolicy({
  view: () => true,
  update: (user, post) => user.id === post.authorId,
  delete: (user, post) => user.id === post.authorId || user.isAdmin,
});
```

```ts
import { requireAuth, authorize } from "@kwivajs/auth";

api.put("/posts/:id", {
  name: "posts.update",
  middleware: [requireAuth()],
  handler: async (ctx) => {
    const post = await Post.findOrFail(ctx.params.id);
    authorize(PostPolicy, ctx.user, "update", post);
    return ctx.json(await post.update(ctx.body));
  },
});
```

## 10. Application with plugins

```ts
// bootstrap/app.ts
import { defineApp } from "@kwivajs/core";
import { corsPlugin } from "@kwivajs/http/cors";
import { openapiPlugin } from "@kwivajs/http/openapi";

export default defineApp({
  name: "api",
  plugins: [
    corsPlugin({ origin: ["https://app.example"] }),
    openapiPlugin({ path: "/docs" }),
  ],
});
```

## 11. WebSocket application

```ts
// src/app/http/controllers/chat.ts
import { defineController, v } from "@kwivajs/http";

const ChatMessage = v.object({ text: v.string() });

export const ChatController = defineController({
  routes: (api) => {
    api.ws("/ws/chat/:room", {
      name: "chat.room",
      input: { params: v.object({ room: v.string() }) },
      message: ChatMessage,
      handler: async function* (ctx) {
        for await (const message of ctx.messages) {
          yield { from: ctx.user?.id ?? "anon", text: message.text };
        }
      },
    });
  },
});
```

Client:

```ts
const { data, send, status } = useWsSubscription("ChatController.room", {
  params: { room: "general" },
});
```

## 12. Fully structured enterprise application

```
bootstrap/app.ts
src/config/{server,database,auth,cache,jobs,storage,mail,client}.ts
src/modules/
  catalog/{module.ts,models,services,http,jobs}
  orders/{module.ts,models,services,http,policies,jobs}
  billing/{module.ts,services,http}
  identity/{module.ts,providers}
src/app/commands/
src/ui/pages/
tests/
```

```ts
// bootstrap/app.ts
import { defineApp } from "@kwivajs/core";
import { CatalogModule } from "../modules/catalog/module.ts";
import { OrdersModule } from "../modules/orders/module.ts";
import { BillingModule } from "../modules/billing/module.ts";
import { IdentityModule } from "../modules/identity/module.ts";
import { openapiPlugin } from "@kwivajs/http/openapi";

export default defineApp({
  name: "commerce",
  modules: [IdentityModule, CatalogModule, OrdersModule, BillingModule],
  plugins: [openapiPlugin({ path: "/admin/docs" })],
});
```

```ts
// src/modules/orders/module.ts
export const OrdersModule = defineModule("orders", {
  imports: [CatalogModule, BillingModule, IdentityModule],
  providers: [OrderService, CheckoutService, OrderPolicy],
  exports: [OrderService],
  controllers: [OrderController],
  routes: [webhookRoutes],
});
```

```ts
// src/modules/orders/jobs/send-receipt.ts
import { defineJob } from "@kwivajs/jobs";

export const SendReceipt = defineJob({
  tries: 3,
  backoff: "exponential",
  handler: async ({ orderId }) => {
    const order = await Order.findOrFail(orderId);
    await loadService(Mailer).send(ReceiptMail, order);
  },
});
```

Everything above composes through one `defineApp`, one request pipeline, and one
lifecycle.
