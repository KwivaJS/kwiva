// Wave 0a regression — eager loading / aggregates must honour soft-delete and
// tenant scoping (previously bypassed by raw `select *`).

import { beforeEach, describe, expect, test } from "bun:test"

import { resetModels, syncModels } from "./index.js"
import { defineModel, type Model } from "./define-model.js"

const Team: Model = defineModel("team", (f) => ({
	id: f.id(),
	name: f.string(),
	tenantId: f.string(),
	members: f.hasMany(() => Member),
}), { tenantField: "tenantId" })

const Member: Model = defineModel("member", (f) => ({
	id: f.id(),
	name: f.string(),
	tenantId: f.string(),
	team: f.belongsTo(() => Team),
}), { tenantField: "tenantId", softDelete: true })

beforeEach(() => {
	resetModels()
	syncModels()
})

describe("eager loading honours scope", () => {
	test("with() excludes soft-deleted and cross-tenant children", async () => {
		const team = await Team.create({ name: "Acme" }, { tenantId: "t1" })
		const active = await Member.create({ name: "a", teamId: team.id }, { tenantId: "t1" })
		const deleted = await Member.create({ name: "b", teamId: team.id }, { tenantId: "t1" })
		await Member.delete(deleted.id, { tenantId: "t1" })
		await Member.create({ name: "leak", teamId: team.id }, { tenantId: "t2" })

		const [loaded] = await Team.query({ tenantId: "t1" }).with("members").all()
		const members = loaded!.members as Array<{ id: string }>
		expect(members.map((m) => m.id)).toEqual([active.id as string])
	})

	test("withCount() excludes soft-deleted and cross-tenant children", async () => {
		const team = await Team.create({ name: "Acme" }, { tenantId: "t1" })
		await Member.create({ name: "a", teamId: team.id }, { tenantId: "t1" })
		const deleted = await Member.create({ name: "b", teamId: team.id }, { tenantId: "t1" })
		await Member.delete(deleted.id, { tenantId: "t1" })
		await Member.create({ name: "leak", teamId: team.id }, { tenantId: "t2" })

		const [counted] = await Team.query({ tenantId: "t1" }).withCount("members").all()
		expect(counted!.membersCount).toBe(1)
	})
})
