// `kwiva preview` — serve a built app locally. Runs the Nitro server entry
// (`.output/server/index.mjs`) with Bun. See foundation/02-build-pipeline-oxc.md.

import { join } from "node:path"

import { register } from "../router.js"
import { OUTPUT_DIR } from "./build.js"

/**
 * Resolve the built server file for a project.
 *
 * @param cwd - The project root.
 * @returns The absolute server file path.
 */
export function previewFile(cwd: string = process.cwd()): string {
	return join(cwd, OUTPUT_DIR, "server", "index.mjs")
}

register("preview", {
	description: "serve the built app locally (.output/server/index.mjs)",
	async handler() {
		const cwd = process.cwd()
		const file = previewFile(cwd)
		if (!(await Bun.file(file).exists())) {
			process.stderr.write(`kwiva preview: no build found at ${file} — run "kwiva build" first\n`)
			return 1
		}
		const argv = process.argv.slice(2)
		const portIndex = argv.indexOf("--port")
		const port = portIndex >= 0 ? argv[portIndex + 1] : process.env.PORT
		const env = { ...process.env, ...(port !== undefined ? { PORT: port } : {}) }
		const proc = Bun.spawn(["bun", file], {
			cwd,
			env,
			stdout: "inherit",
			stderr: "inherit",
		})
		process.stdout.write(`kwiva preview: serving ${file}\n`)
		return await proc.exited
	},
})
