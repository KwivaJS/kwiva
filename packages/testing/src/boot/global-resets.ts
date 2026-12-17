// Process-global resets for everything an app boot can mutate.
//
// `applyConfigSections` and unit mounting initialize process-wide singletons
// (event bus, cache, KV, storage, mail, queue, workflows, presence, …). The
// kernel owns their disposers so `BootedRoot.shutdown()` leaves nothing behind
// for the next app or test in the same process (ADR-0024, ADR-0137).

import { resetDefaultRegistry } from "@kwivajs/auth";
import { resetClient, resetQueryClient } from "@kwivajs/client";
import { resetCache, resetKv } from "@kwivajs/core";
import { resetRegistry } from "@kwivajs/data";
import { disposeEventBus, resetEventsConfig } from "@kwivajs/events";
import {
  resetChannels,
  resetHub,
  resetPresence,
  resetRateLimits,
} from "@kwivajs/http";
import {
  resetConnectionPriorities,
  resetDefaultEngine,
  resetDispatcher,
  resetOutboxStore,
} from "@kwivajs/jobs";
import { resetMailConfig, resetTransport } from "@kwivajs/mail";
import { resetStorage } from "@kwivajs/storage";
import { resetWorkflows } from "@kwivajs/workflows";

/** Run one reset, collecting (not swallowing) its failure. */
async function settle(
  run: () => void | Promise<void>,
  errors: unknown[]
): Promise<void> {
  try {
    await run();
  } catch (error) {
    errors.push(error);
  }
}

/**
 * Reset every process-global a boot may have touched. Each reset runs even
 * when an earlier one fails; the first failure is rethrown afterwards.
 */
export async function resetBootGlobals(): Promise<void> {
  const errors: unknown[] = [];
  await settle(() => disposeEventBus(), errors);
  await settle(() => resetEventsConfig(), errors);
  await settle(() => resetWorkflows(), errors);
  await settle(() => resetDefaultEngine(), errors);
  await settle(() => resetConnectionPriorities(), errors);
  await settle(() => resetOutboxStore(), errors);
  await settle(() => resetDispatcher(), errors);
  await settle(() => resetMailConfig(), errors);
  await settle(() => resetTransport(), errors);
  await settle(() => resetCache(), errors);
  await settle(() => resetKv(), errors);
  await settle(() => resetStorage(), errors);
  await settle(() => resetPresence(), errors);
  await settle(() => resetHub(), errors);
  await settle(() => resetChannels(), errors);
  await settle(() => resetRateLimits(), errors);
  await settle(() => resetDefaultRegistry(), errors);
  await settle(() => resetClient(), errors);
  await settle(() => resetQueryClient(), errors);
  await settle(() => resetRegistry(), errors);
  const first = errors[0];
  if (first !== undefined) throw first;
}
