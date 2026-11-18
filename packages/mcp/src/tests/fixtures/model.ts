// Shared test fixtures — a registered model with documented fields.

import { defineModel, registerModel, resetRegistry } from "@kwiva/data";

/** Register a fresh `Invoice` model for a test and return its const. */
export function registerInvoiceModel(): object {
  resetRegistry();
  const Invoice = defineModel((f) => ({
    amount: f.integer().describe("Total amount in cents"),
    memo: f.string().optional().describe("Free text memo"),
  }));
  registerModel("Invoice", Invoice);
  return Invoice;
}

/** Register a model with generated REST routes disabled. */
export function registerInternalModel(): object {
  resetRegistry();
  const InternalNote = defineModel(
    (f) => ({ body: f.string().describe("Note body") }),
    { routes: false }
  );
  registerModel("InternalNote", InternalNote);
  return InternalNote;
}
