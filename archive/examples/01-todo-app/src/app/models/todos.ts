import { defineModel } from "@kwiva/data"

export default defineModel(
	"todos",
	(f) => ({
		title: f.string().validation((s) => s.min(1).max(120)),
		done: f.boolean().default(false),
		dueAt: f.date().optional(),
	}),
	{ timestamps: true },
)
