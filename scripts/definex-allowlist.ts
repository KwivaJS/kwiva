// The public factory catalog (ADR-0009, ADR-0139). Shared by the surface gate
// and the API-reference generator so both read one list. Provider adapters are
// selected by `src/config/*.ts` sections and are never app-facing factories.

export const PUBLIC_DEFINE_FACTORIES = [
  "defineApp",
  "defineCommand",
  "defineConfig",
  "defineContract",
  "defineController",
  "defineEvent",
  "defineFactory",
  "defineGate",
  "defineIsland",
  "defineJob",
  "defineListener",
  "defineMail",
  "defineMcpTool",
  "defineMiddleware",
  "defineMigration",
  "defineModel",
  "defineModule",
  "definePage",
  "definePolicy",
  "defineRoute",
  "defineSeeder",
  "defineService",
  "defineSubscriber",
  "defineTask",
  "defineWorkflow",
] as const;

export const PROVIDER_ADAPTER_FACTORIES = [
  "defineBetterAuth",
  "defineMailTransport",
  "definePgBossQueue",
  "defineRedisStore",
  "defineResendTransport",
  "defineSmtpTransport",
] as const;
