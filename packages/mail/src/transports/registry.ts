// Transport registry — makes `MailConfig.transport` selectable at boot.
// Providers declare a `MailTransportDefinition`; config names one of them.

import { getMailConfig } from "../mail/config";
import { ConsoleTransport, MemoryTransport } from "./transports";
import type { MailTransportDefinition, Transport } from "./types";

const registered = new Map<string, MailTransportDefinition>();

/** Register a mail transport provider (last registration wins). */
export function registerMailTransport(
  definition: MailTransportDefinition
): void {
  registered.set(definition.name, definition);
}

/** Remove a registered provider (tests, hot reload). */
export function unregisterMailTransport(name: string): boolean {
  return registered.delete(name);
}

/** Names available for `MailConfig.transport`. */
export function mailTransportNames(): string[] {
  return [...registered.keys()];
}

/** Clear the registry (tests). */
export function resetMailTransports(): void {
  registered.clear();
}

/**
 * Resolve the configured transport. Built-ins need no registration; provider
 * transports are created from their registered definition. Returns undefined
 * when config is absent or names an unknown provider.
 */
export function createTransportFromConfig(): Transport | undefined {
  const config = getMailConfig();
  const name = config?.transport;
  if (name === undefined) return undefined;
  if (name === "memory") return new MemoryTransport();
  if (name === "console") return new ConsoleTransport();
  return registered.get(name)?.create(config);
}
