// Relation write handles — `row.relation("comments").create(...)`,
// `row.relation("tags").attach(...)`, etc. (Eloquent's HasOneOrMany /
// BelongsToMany / BelongsTo write surface). See docs/framework/foundation/03.

import { sql } from "drizzle-orm"
import pluralize from "pluralize"
import type { ModelIR, RelationIR } from "@kwiva/schema"

import type { KwivaDatabase, QueryContext } from "./db.js"
import { allColumns } from "./drizzle-adapter.js"
import { decodeValue } from "./sql-types.js"
import { UnknownRelationError } from "./errors.js"
import type { ModelHandle, Registry, Row } from "./query-builder.js"

function singular(name: string): string {
	return pluralize.singular(name)
}

function primaryKeyField(ir: ModelIR): string {
	const pk = ir.fields.find((field) => field.primaryKey)
	if (pk === undefined) throw new Error(`model "${ir.name}" has no primary key`)
	return pk.name
}

function hydrate(ir: ModelIR, raw: Row): Row {
	const kinds = new Map(allColumns(ir).map((field) => [field.name, field.kind]))
	const decoded: Row = {}
	for (const [key, value] of Object.entries(raw)) {
		const kind = kinds.get(key)
		decoded[key] = kind === undefined ? value : decodeValue(kind, value)
	}
	return decoded
}

/** A `belongsTo` relation handle (`post.relation("author")`). */
export interface BelongsToHandle {
	readonly kind: "belongsTo"
	readonly name: string
	/** Set the foreign key to `targetId`. */
	associate(targetId: unknown): Promise<void>
	/** Null the foreign key. */
	dissociate(): Promise<void>
	/** Fetch the related row. */
	get(): Promise<Row | null>
}

/** A `hasOne` / `hasMany` relation handle (`post.relation("comments")`). */
export interface HasManyHandle {
	readonly kind: "hasOne" | "hasMany"
	readonly name: string
	/** Insert a related row with the foreign key preset. */
	create(data: Row): Promise<Row>
	/** Insert several related rows. */
	createMany(rows: Row[]): Promise<Row[]>
	/** Persist an existing row as related (insert or update). */
	save(row: Row): Promise<Row>
	/** Fetch all related rows. */
	get(): Promise<Row[]>
}

/** A `belongsToMany` relation handle (`post.relation("tags")`). */
export interface BelongsToManyHandle {
	readonly kind: "belongsToMany"
	readonly name: string
	/** Attach one or more related ids via the join model. */
	attach(ids: unknown | unknown[]): Promise<void>
	/** Detach all (or the given) related ids. */
	detach(ids?: unknown | unknown[]): Promise<void>
	/** Replace the related set with `ids`. */
	sync(ids: unknown[]): Promise<void>
	/** Attach ids that are not already present. */
	syncWithoutDetaching(ids: unknown[]): Promise<void>
	/** Toggle each id: attach when absent, detach when present. */
	toggle(ids: unknown | unknown[]): Promise<void>
	/** Update columns on the join row for a related id. */
	updateExistingPivot(id: unknown, attributes: Row): Promise<void>
	/** Declare extra pivot columns to expose (chaining no-op for reads). */
	withPivot(...columns: string[]): BelongsToManyHandle
	/** Fetch all related rows. */
	get(): Promise<Row[]>
}

/** The union returned by `row.relation(name)`. */
export type RelationHandle = BelongsToHandle | HasManyHandle | BelongsToManyHandle

/**
 * Inputs used to build a relation handle.
 *
 * @see createRelationHandle
 */
export interface RelationHandleInput {
	db: KwivaDatabase
	registry: Registry
	ir: ModelIR
	parentId: unknown
	relation: string
	ctx: QueryContext
}

function asArray(value: unknown | unknown[]): unknown[] {
	return Array.isArray(value) ? value : [value]
}

function relationOf(ir: ModelIR, name: string): RelationIR {
	const rel = ir.relations.find((entry) => entry.name === name)
	if (rel === undefined) throw new UnknownRelationError(ir.name, name)
	return rel
}

function targetHandle(registry: Registry, rel: RelationIR): ModelHandle {
	const handle = registry.get(rel.target)
	if (handle === undefined) throw new Error(`relation "${rel.name}" targets unknown model "${rel.target}"`)
	return handle
}

/**
 * Build the write handle for a relation on a specific parent row.
 *
 * @param input - Database, registry, model IR, parent id, relation name, ctx.
 * @returns A kind-discriminated `RelationHandle`.
 *
 * @see BelongsToHandle
 * @see HasManyHandle
 * @see BelongsToManyHandle
 */
export function createRelationHandle(input: RelationHandleInput): RelationHandle {
	const rel = relationOf(input.ir, input.relation)
	if (rel.kind === "belongsTo") return belongsToHandle(input, rel)
	if (rel.kind === "belongsToMany") return belongsToManyHandle(input, rel)
	return hasManyHandle(input, rel)
}

function belongsToHandle(input: RelationHandleInput, rel: RelationIR): BelongsToHandle {
	const fk = `${rel.name}Id`
	const pk = primaryKeyField(input.ir)
	const target = targetHandle(input.registry, rel)
	return {
		kind: "belongsTo",
		name: rel.name,
		async associate(targetId: unknown) {
			input.db.runQuery(
				sql`update ${sql.identifier(input.ir.name)} set ${sql.identifier(fk)} = ${targetId} where ${sql.identifier(pk)} = ${input.parentId}`,
			)
		},
		async dissociate() {
			input.db.runQuery(
				sql`update ${sql.identifier(input.ir.name)} set ${sql.identifier(fk)} = null where ${sql.identifier(pk)} = ${input.parentId}`,
			)
		},
		async get() {
			const parent = input.db.allQuery<Row>(
				sql`select ${sql.identifier(fk)} as "v" from ${sql.identifier(input.ir.name)} where ${sql.identifier(pk)} = ${input.parentId} limit 1`,
			)[0]
			const value = parent?.v
			if (value === undefined || value === null) return null
			const rows = target.find !== undefined
				? await target.find(value, input.ctx)
				: null
			if (rows !== null) return rows
			const fetched = input.db.allQuery<Row>(
				sql`select * from ${sql.identifier(target.ir.name)} where ${sql.identifier(primaryKeyField(target.ir))} = ${value} limit 1`,
			)[0]
			return fetched === undefined ? null : hydrate(target.ir, fetched)
		},
	}
}

function hasManyHandle(input: RelationHandleInput, rel: RelationIR): HasManyHandle {
	const fk = `${singular(input.ir.name)}Id`
	const pk = primaryKeyField(input.ir)
	const target = targetHandle(input.registry, rel)
	const insert = async (data: Row): Promise<Row> => {
		if (target.create === undefined) throw new Error(`model "${target.name}" does not support create() in this context`)
		return target.create({ ...data, [fk]: input.parentId }, input.ctx)
	}
	return {
		kind: rel.kind === "hasOne" ? "hasOne" : "hasMany",
		name: rel.name,
		create: insert,
		async createMany(rows: Row[]) {
			const created: Row[] = []
			for (const row of rows) created.push(await insert(row))
			return created
		},
		async save(row: Row) {
			const targetPk = primaryKeyField(target.ir)
			const existing = row[targetPk]
			if (existing === undefined || existing === null) return insert({ ...row, [fk]: input.parentId })
			if (target.create === undefined) throw new Error(`model "${target.name}" does not support save() in this context`)
			input.db.runQuery(
				sql`update ${sql.identifier(target.ir.name)} set ${sql.join(
					Object.entries(row).map(([key, value]) => sql`${sql.identifier(key)} = ${value}`),
					sql`, `,
				)} where ${sql.identifier(targetPk)} = ${existing}`,
			)
			const fetched = input.db.allQuery<Row>(
				sql`select * from ${sql.identifier(target.ir.name)} where ${sql.identifier(targetPk)} = ${existing} limit 1`,
			)[0]
			return fetched === undefined ? row : hydrate(target.ir, fetched)
		},
		async get() {
			return input.db
				.allQuery<Row>(
					sql`select * from ${sql.identifier(target.ir.name)} where ${sql.identifier(fk)} = ${input.parentId}`,
				)
				.map((raw) => hydrate(target.ir, raw))
		},
	}
}

function belongsToManyHandle(input: RelationHandleInput, rel: RelationIR): BelongsToManyHandle {
	const through = rel.through
	if (through === undefined) throw new Error(`belongsToMany relation "${rel.name}" has no join model`)
	const sourceFk = `${singular(input.ir.name)}Id`
	const targetFk = `${singular(rel.target)}Id`
	const target = targetHandle(input.registry, rel)
	const throughHandle = input.registry.get(through)

	const linkExists = (targetId: unknown): boolean => {
		const row = input.db.allQuery<Row>(
			sql`select 1 as "x" from ${sql.identifier(through)} where ${sql.identifier(sourceFk)} = ${input.parentId} and ${sql.identifier(targetFk)} = ${targetId} limit 1`,
		)[0]
		return row !== undefined
	}
	const link = async (targetId: unknown): Promise<void> => {
		if (linkExists(targetId)) return
		if (throughHandle?.create === undefined) {
			throw new Error(`join model "${through}" does not support create() in this context`)
		}
		await throughHandle.create({ [sourceFk]: input.parentId, [targetFk]: targetId }, input.ctx)
	}
	const unlink = (targetIds?: unknown[]): void => {
		const filter = targetIds === undefined || targetIds.length === 0
			? sql`${sql.identifier(sourceFk)} = ${input.parentId}`
			: sql`${sql.identifier(sourceFk)} = ${input.parentId} and ${sql.identifier(targetFk)} in (${sql.join(targetIds.map((id) => sql`${id}`), sql`, `)})`
		input.db.runQuery(sql`delete from ${sql.identifier(through)} where ${filter}`)
	}

	const handle: BelongsToManyHandle = {
		kind: "belongsToMany",
		name: rel.name,
		async attach(ids) {
			for (const id of asArray(ids)) await link(id)
		},
		async detach(ids) {
			unlink(ids === undefined ? undefined : asArray(ids))
		},
		async sync(ids) {
			unlink()
			for (const id of ids) await link(id)
		},
		async syncWithoutDetaching(ids) {
			for (const id of ids) await link(id)
		},
		async toggle(ids) {
			for (const id of asArray(ids)) {
				if (linkExists(id)) unlink([id])
				else await link(id)
			}
		},
		async updateExistingPivot(id, attributes) {
			const entries = Object.entries(attributes)
			if (entries.length === 0) return
			input.db.runQuery(
				sql`update ${sql.identifier(through)} set ${sql.join(
					entries.map(([key, value]) => sql`${sql.identifier(key)} = ${value}`),
					sql`, `,
				)} where ${sql.identifier(sourceFk)} = ${input.parentId} and ${sql.identifier(targetFk)} = ${id}`,
			)
		},
		withPivot() {
			return handle
		},
		async get() {
			const targetPk = primaryKeyField(target.ir)
			return input.db
				.allQuery<Row>(
					sql`select ${sql.identifier(target.ir.name)}.* from ${sql.identifier(target.ir.name)} join ${sql.identifier(through)} on ${sql.identifier(target.ir.name)}.${sql.identifier(targetPk)} = ${sql.identifier(through)}.${sql.identifier(targetFk)} where ${sql.identifier(through)}.${sql.identifier(sourceFk)} = ${input.parentId}`,
				)
				.map((raw) => hydrate(target.ir, raw))
		},
	}
	return handle
}
