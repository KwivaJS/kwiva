# Public API specification (index)

> Consolidated signatures for the app-facing surface. Detailed rationale and
> examples live in `docs/ground-up/04-public-api/`.

## @kwivajs/core

```ts
defineApp(options: AppDefinition): AppDefinition
createApp(def: AppDefinition, options?: { root?: string; env?: Env }): Promise<AppInstance>
defineConfig<T>(section: T): T
defineModule(name: string, options: ModuleOptions): ModuleDefinition
defineProvider<T>(options: ProviderOptions<T>): ProviderDefinition<T>
defineService<T>(options: ServiceOptions<T>): ServiceDefinition<T>
defineCommand(options: CommandOptions): CommandDefinition
env(name: string): EnvRef
config<T = AppConfig>(): T          // inside a runtime scope only
```

Errors: `KwivaError`, `NotFoundError`, `ForbiddenError`, `UnauthorizedError`,
`ConflictError`, `ValidationError`, `RateLimitedError`.
Types: `AppContext`, `RequestContext`, `Session`, `User`, `ModelDefinition`,
`StandardSchema`.

## @kwivajs/http

```ts
defineController(options: ControllerOptions): ControllerDefinition
defineMiddleware<TExt>(step: MiddlewareStep<TExt>): Middleware<TExt>
defineContract(options: ContractOptions): Contract
defineRoute(options: RouteOptions): RouteDefinition
createHttpServer(options?: ServerOptions): HttpServer
routeUrl(name: string, params?: Record<string, string | number>): string
v                                   // Valibot namespace (sealed)
```

Context helpers: `json`, `text`, `html`, `redirect`, `noContent`, `stream`,
`waitUntil`, `header`, `setHeaders`.

## @kwivajs/data

```ts
defineModel(name, fields, options?): Model
defineMigration(name, up, down?): Migration
defineSeeder(handler): Seeder
defineFactory(model, generator): Factory
migrate | migrateStatus | migrateDown | migrateGenerate
db | transaction | getDb
```

## @kwivajs/auth

```ts
definePolicy(rules): Policy
defineGate(check): Gate
requireAuth(): Middleware
guestOnly(options?): Middleware
can(ability: string, resource?: unknown): boolean
authorize(policy, user, action, resource): void
```

## @kwivajs/events / @kwivajs/jobs

```ts
defineEvent<T>(options?): Event<T>
emit(event, payload): Promise<void>
defineListener(options): Listener
defineJob(options): Job
dispatch(job, input): Promise<void>
startWorker(options): WorkerHandle
startScheduler(options?): SchedulerHandle
```

## @kwivajs/mail / @kwivajs/storage

```ts
defineMail(options): Mailable
storage.put/get/exists/delete/list/url/signedUrl
storage.withTenant(tenant)
```

## @kwivajs/mcp

```ts
defineMcpTool(options): McpTool
```

## @kwivajs/client

```ts
client; // typed proxy
initClient(options) | resetClient();
useResource | useList | useMutation | useInfiniteList | useForm | useUpload;
useWsSubscription | useConnectionState;
```

## @kwivajs/ui

```ts
definePage(options): PageDefinition
defineIsland(options): IslandDefinition
renderRoute | streamPage | renderDocument
Link | useNavigate | useParams | useSearch
```

## @kwivajs/testing

```ts
withApp(options, fn)
createTestApp(def, options?)
fakeQueue() | fakeEvents() | fakeMail() | memoryStorage()
```

## @kwivajs/cli

The `kwiva` binary: `new`, `dev`, `build`, `serve`, `test`, `migrate*`, `db:seed`,
`route:list`, `make:*`, `queue:*`, `schedule:*`, `mcp*`, `about`, `doctor`, `env`.
