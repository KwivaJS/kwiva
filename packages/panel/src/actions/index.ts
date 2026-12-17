// Action runner: sync/queued execution, replay protection, reauthorization.

export interface ActionRequest {
  readonly action: string;
  readonly actor: string;
  readonly input: unknown;
  readonly idempotencyKey?: string;
  readonly ability?: string;
}

export interface ActionResult {
  readonly ok: boolean;
  readonly value?: unknown;
  readonly error?: string;
}

type Handler = (input: unknown) => unknown | Promise<unknown>;

export function createActionRunner(
  handlers: Readonly<Record<string, Handler>>,
  authorize: (ability: string, actor: string) => boolean = () => true
) {
  const seen = new Set<string>();
  return {
    async run(request: ActionRequest): Promise<ActionResult> {
      if (request.idempotencyKey !== undefined) {
        if (seen.has(request.idempotencyKey))
          return { ok: true, value: undefined };
        seen.add(request.idempotencyKey);
      }
      if (
        request.ability !== undefined &&
        !authorize(request.ability, request.actor)
      ) {
        return { ok: false, error: "FORBIDDEN" };
      }
      const handler = handlers[request.action];
      if (handler === undefined) return { ok: false, error: "UNKNOWN_ACTION" };
      try {
        return { ok: true, value: await handler(request.input) };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : "INTERNAL",
        };
      }
    },
  };
}
