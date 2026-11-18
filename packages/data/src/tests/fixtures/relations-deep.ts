// Fixtures for through + polymorphic relations (R2b Wave 1).
//
// Through: Shop → Customer → Order (`hasManyThrough` / `hasOneThrough`).
// Polymorphic: Article/Photo share Notes (`morphTo`/`morphMany`) and Labels
// (`morphToMany`).

import { defineModel } from "../../model/define-model";

export const Shop = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
    customers: f.hasMany("customer"),
    orders: f.hasManyThrough("order", "customer"),
    firstOrder: f.hasOneThrough("order", "customer"),
  }),
  { timestamps: true }
);

export const Customer = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
    shop: f.belongsTo("shop"),
    orders: f.hasMany("order"),
  }),
  { timestamps: true }
);

export const Order = defineModel(
  (f) => ({
    id: f.id(),
    reference: f.string(),
    customer: f.belongsTo("customer"),
  }),
  { timestamps: true }
);

export const Article = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    notes: f.morphMany("note", "notable"),
    labels: f.morphToMany("label", "labelable"),
  }),
  { timestamps: true }
);

export const Photo = defineModel(
  (f) => ({
    id: f.id(),
    url: f.string(),
    notes: f.morphMany("note", "notable"),
    labels: f.morphToMany("label", "labelable"),
  }),
  { timestamps: true }
);

export const Note = defineModel(
  (f) => ({
    id: f.id(),
    body: f.text(),
    notable: f.morphTo(),
  }),
  { timestamps: true }
);

export const Label = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
  }),
  { timestamps: true }
);

export const ALL_DEEP_FIXTURES = [
  { name: "Shop", model: Shop },
  { name: "Customer", model: Customer },
  { name: "Order", model: Order },
  { name: "Article", model: Article },
  { name: "Photo", model: Photo },
  { name: "Note", model: Note },
  { name: "Label", model: Label },
] as const;
