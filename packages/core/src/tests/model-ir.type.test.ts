// Type-level test: the frozen IR accepts a full Eloquent-style model
// definition and derives the expected shapes (Eloquent parity).

import { describe, expectTypeOf, test } from "bun:test";

import { toSnakeCase } from "../index";
import type {
  ModelDefinition,
  FieldKind,
  RelationKind,
  ModelHook,
} from "../index";

const user: ModelDefinition = {
  irVersion: 1,
  fields: {
    id: {
      name: "id",
      column: "id",
      kind: "id",
      nullable: false,
      hasDefault: false,
      unique: true,
      indexed: true,
      primaryKey: true,
    },
    name: {
      name: "name",
      column: "name",
      kind: "string",
      nullable: false,
      hasDefault: false,
      unique: false,
      indexed: false,
      primaryKey: false,
    },
  },
  relations: {},
  indexes: [],
  options: { timestamps: true, softDelete: false, audit: true, routes: true },
  hooks: [],
  scopes: [],
};

describe("model IR types (Eloquent parity)", () => {
  test("a full ModelDefinition literal satisfies the contract", () => {
    expectTypeOf(user).toMatchTypeOf<ModelDefinition>();
  });

  test("field kinds are the documented union", () => {
    expectTypeOf<FieldKind>().toEqualTypeOf<
      | "id"
      | "uuid"
      | "string"
      | "text"
      | "integer"
      | "bigint"
      | "float"
      | "boolean"
      | "date"
      | "time"
      | "dateTime"
      | "enum"
      | "json"
      | "vector"
    >();
  });

  test("relation kinds cover Eloquent cardinality + polymorphism", () => {
    expectTypeOf<RelationKind>().toEqualTypeOf<
      | "belongsTo"
      | "hasOne"
      | "hasMany"
      | "manyToMany"
      | "hasOneThrough"
      | "hasManyThrough"
      | "morphTo"
      | "morphMany"
      | "morphToMany"
    >();
  });

  test("hook names are the Eloquent event set, Kwiva-named", () => {
    expectTypeOf<ModelHook>().toEqualTypeOf<
      | "beforeCreate"
      | "afterCreate"
      | "beforeUpdate"
      | "afterUpdate"
      | "beforeSave"
      | "afterSave"
      | "beforeDelete"
      | "afterDelete"
      | "beforeRestore"
      | "afterRestore"
      | "beforeForceDelete"
      | "afterForceDelete"
      | "beforeFind"
      | "afterFind"
    >();
  });

  test("toSnakeCase is a string transform", () => {
    expectTypeOf(toSnakeCase("publishedAt")).toBeString();
  });
});
