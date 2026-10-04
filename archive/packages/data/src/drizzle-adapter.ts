// IR → SQLite table definitions + DDL. Owns every Drizzle touchpoint for the
// data package (ADR-0016 — engine hidden). See docs/framework/data/01-database.md.

import {
	blob,
	integer,
	real,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core"
import type { ColumnBuilderBase } from "drizzle-orm"
import type { FieldIR, ModelIR } from "@kwiva/schema"

import { sqlLiteral, sqlTypeFor } from "./sql-types.js"

/** Columns injected by model options (timestamps/softDelete/audit). */
export function injectedFields(ir: ModelIR): FieldIR[] {
	const injected: FieldIR[] = []
	const column = (name: string, kind: FieldIR["kind"], optional: boolean): FieldIR => ({
		name,
		kind,
		optional,
		hasDefault: false,
		unique: false,
		indexed: false,
		primaryKey: false,
		autoincrement: false,
		hasValidation: false,
	})
	if (ir.options.timestamps) {
		injected.push(column("createdAt", "timestamp", false))
		injected.push(column("updatedAt", "timestamp", false))
	}
	if (ir.options.softDelete) injected.push(column("deletedAt", "timestamp", true))
	if (ir.options.audit) {
		injected.push(column("createdBy", "string", true))
		injected.push(column("updatedBy", "string", true))
	}
	return injected
}

/**
 * `belongsTo` relations imply a foreign-key column on this model.
 *
 * `author: f.belongsTo(() => User)` ⇒ `authorId`, always `string`, optional,
 * and indexed. Other relation kinds express the FK on the *other* side.
 *
 * @param ir - The model IR.
 * @returns The synthetic FK field IRs.
 *
 * @see allColumns
 */
export function relationForeignKeys(ir: ModelIR): FieldIR[] {
	const out: FieldIR[] = []
	for (const relation of ir.relations) {
		if (relation.kind !== "belongsTo") continue
		out.push({
			name: `${relation.name}Id`,
			kind: "string",
			optional: true,
			hasDefault: false,
			unique: false,
			indexed: true,
			primaryKey: false,
			autoincrement: false,
			hasValidation: false,
		})
	}
	return out
}

/**
 * The full column set for a model: declared fields + relation FKs +
 * option-injected columns (timestamps/softDelete/audit).
 *
 * This is the authoritative list the query builder validates field names
 * against and the DDL renderer iterates.
 *
 * @param ir - The model IR.
 * @returns Field IRs for every physical column on the table.
 *
 * @see relationForeignKeys
 * @see injectedFields
 */
export function allColumns(ir: ModelIR): FieldIR[] {
	return [...ir.fields, ...relationForeignKeys(ir), ...injectedFields(ir)]
}

function columnDefinition(field: FieldIR): string {
	const id = `"${field.name}"`
	if (field.primaryKey) {
		if (field.autoincrement) return `${id} INTEGER PRIMARY KEY AUTOINCREMENT`
		return `${id} ${sqlTypeFor(field.kind)} PRIMARY KEY`
	}
	let def = `${id} ${sqlTypeFor(field.kind)}`
	if (!field.optional) def += " NOT NULL"
	if (field.hasDefault) def += ` DEFAULT ${sqlLiteral(field.kind, field.default)}`
	if (field.unique) def += " UNIQUE"
	return def
}

/**
 * All DDL statements needed to create a model's table.
 *
 * Returns the `CREATE TABLE IF NOT EXISTS` statement followed by one
 * `CREATE ... INDEX IF NOT EXISTS` statement per configured index.
 *
 * @param ir - The model IR.
 * @returns An ordered list of DDL statements.
 *
 * @see dropTableStatement
 */
export function createTableStatements(ir: ModelIR): string[] {
	const parts = allColumns(ir).map(columnDefinition)
	for (const unique of ir.options.uniques) {
		parts.push(`UNIQUE (${unique.map((c) => `"${c}"`).join(", ")})`)
	}
	const statements = [
		`CREATE TABLE IF NOT EXISTS "${ir.name}" (\n  ${parts.join(",\n  ")}\n)`,
	]
	for (const index of ir.options.indexes) {
		const cols = index.columns.map((c) => `"${c}"`).join(", ")
		const name = `${ir.name}_${index.columns.join("_")}_idx`
		statements.push(
			`CREATE ${index.unique ? "UNIQUE " : ""}INDEX IF NOT EXISTS "${name}" ON "${ir.name}" (${cols})`,
		)
	}
	return statements
}

/**
 * The `DROP TABLE IF EXISTS` statement for a model.
 *
 * @param ir - The model IR.
 * @returns The DDL statement.
 *
 * @see createTableStatements
 */
export function dropTableStatement(ir: ModelIR): string {
	return `DROP TABLE IF EXISTS "${ir.name}"`
}

/**
 * The Drizzle table object for a model.
 *
 * Used by the migration engine (B020) and as a typed handle; execution in M1
 * goes through `db.run(sql…)`. Column types are mapped from the IR via
 * `sqlTypeFor` with `boolean`/`timestamp`/`json` modes.
 *
 * @param ir - The model IR.
 * @returns A Drizzle `sqliteTable`.
 */
export function buildTable(ir: ModelIR) {
	const columns: Record<string, ColumnBuilderBase> = {}
	for (const field of allColumns(ir)) {
		const sqlType = sqlTypeFor(field.kind)
		let column: ColumnBuilderBase
		if (sqlType === "INTEGER" && field.kind === "boolean") {
			column = integer(field.name, { mode: "boolean" })
		} else if (sqlType === "INTEGER" && field.kind === "timestamp") {
			column = integer(field.name, { mode: "timestamp" })
		} else if (sqlType === "TEXT" && field.kind === "json") {
			column = text(field.name, { mode: "json" })
		} else if (sqlType === "TEXT") {
			column = text(field.name)
		} else if (sqlType === "INTEGER") {
			column = integer(field.name)
		} else if (sqlType === "REAL") {
			column = real(field.name)
		} else {
			column = blob(field.name)
		}
		columns[field.name] = column
	}
	return sqliteTable(ir.name, columns)
}
