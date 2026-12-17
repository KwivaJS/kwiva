// Shared test fixtures — a registered model with documented fields.

import { defineModel, resetRegistry } from "@kwivajs/data";

/** Register a fresh `Invoice` model for a test and return its const. */
export function registerInvoiceModel(): object {
  resetRegistry();
  const Invoice = defineModel(
    (f) => ({
      amount: f.integer().describe("Total amount in cents"),
      memo: f.string().optional().describe("Free text memo"),
    }),
    { name: "Invoice" }
  );
  return Invoice;
}

/** Register a model with generated REST routes disabled. */
export function registerInternalModel(): object {
  resetRegistry();
  const InternalNote = defineModel(
    (f) => ({ body: f.string().describe("Note body") }),
    { routes: false, name: "InternalNote" }
  );
  return InternalNote;
}
