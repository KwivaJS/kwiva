import { defineModel } from "../../define-model.js"

export default defineModel("scan_fixtures", (f) => ({
	id: f.id(),
	label: f.string(),
}))
