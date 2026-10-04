// `make:*` generators (B005: make:model; B007: make:controller) and their
// reusable scaffold helpers. See docs/framework/engineering/01-cli.md.

import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"

import { text } from "../prompt.js"
import { register } from "../router.js"
import {
	controllerTemplate,
	eventTemplate,
	factoryTemplate,
	jobTemplate,
	kebab,
	middlewareTemplate,
	migrationTemplate,
	modelTemplate,
	pageFileName,
	pageTemplate,
	policyTemplate,
	seederTemplate,
	serviceTemplate,
	taskTemplate,
	testTemplate,
} from "../templates.js"

/**
 * The result of a scaffold operation.
 *
 * @see scaffoldModel
 * @see scaffoldController
 */
export interface ScaffoldResult {
	/** The resolved file path that was (or would be) written. */
	path: string
	/** Whether a new file was created (false means it already existed). */
	created: boolean
}

/**
 * Options accepted by the scaffold helpers.
 *
 * @see scaffoldModel
 * @see scaffoldController
 */
export interface ScaffoldOptions {
	/** Base directory (defaults to cwd). */
	cwd?: string
	/** Overwrite an existing file. Defaults to false (never clobbers). */
	force?: boolean
}

async function writeNew(file: string, contents: string, force: boolean): Promise<ScaffoldResult> {
	const target = resolve(file)
	await mkdir(dirname(target), { recursive: true })
	const exists = await Bun.file(target).exists()
	if (exists && !force) return { path: target, created: false }
	await writeFile(target, contents, "utf8")
	return { path: target, created: true }
}

/**
 * Write `src/app/models/<name>.ts` from the model template.
 *
 * @param name - The model name (camelCase or kebab-case; normalized internally).
 * @param options - cwd and force options.
 * @returns A `ScaffoldResult` with the resolved path.
 */
export function scaffoldModel(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	const cwd = options.cwd ?? process.cwd()
	const file = join(cwd, "src", "app", "models", `${kebab(name)}.ts`)
	return writeNew(file, modelTemplate(name), options.force ?? false)
}

/**
 * Write `src/app/http/controllers/<name>.ts` from the controller template.
 *
 * @param name - The controller name (camelCase or kebab-case; normalized internally).
 * @param options - cwd and force options.
 * @returns A `ScaffoldResult` with the resolved path.
 */
export function scaffoldController(
	name: string,
	options: ScaffoldOptions = {},
): Promise<ScaffoldResult> {
	const cwd = options.cwd ?? process.cwd()
	const file = join(cwd, "src", "app", "http", "controllers", `${kebab(name)}.ts`)
	return writeNew(file, controllerTemplate(name), options.force ?? false)
}

/**
 * Write `src/ui/pages/<name>.tsx` from the page template.
 *
 * @param name - The page route name (e.g. `posts.$id`).
 * @param options - cwd and force options.
 * @returns A `ScaffoldResult` with the resolved path.
 */
export function scaffoldPage(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	const cwd = options.cwd ?? process.cwd()
	const file = join(cwd, "src", "ui", "pages", pageFileName(name))
	return writeNew(file, pageTemplate(name), options.force ?? false)
}

function report(result: ScaffoldResult, label: string): number {
	if (result.created) {
		process.stdout.write(`created ${label} ${result.path}\n`)
		return 0
	}
	process.stdout.write(`${label} already exists: ${result.path}\n`)
	return 0
}

register("make:model", {
	description: "scaffold src/app/models/<name>.ts",
	async handler({ positional }) {
		const name = positional[0] ?? (await text({ message: "model name?" }, "name"))
		return report(await scaffoldModel(name), "model")
	},
})

register("make:controller", {
	description: "scaffold src/app/http/controllers/<name>.ts",
	async handler({ positional }) {
		const name = positional[0] ?? (await text({ message: "controller name?" }, "name"))
		return report(await scaffoldController(name), "controller")
	},
})

register("make:page", {
	description: "scaffold src/ui/pages/<name>.tsx",
	async handler({ positional }) {
		const name = positional[0] ?? (await text({ message: "page route (e.g. posts.$id)?" }, "index"))
		return report(await scaffoldPage(name), "page")
	},
})

async function scaffoldInto(
	file: string,
	contents: string,
	options: ScaffoldOptions,
): Promise<ScaffoldResult> {
	const cwd = options.cwd ?? process.cwd()
	return writeNew(join(cwd, file), contents, options.force ?? false)
}

/** `src/app/http/middleware/<name>.ts` */
export function scaffoldMiddleware(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	return scaffoldInto(join("src", "app", "http", "middleware", `${kebab(name)}.ts`), middlewareTemplate(name), options)
}

/** `src/app/policies/<name>.ts` */
export function scaffoldPolicy(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	return scaffoldInto(join("src", "app", "policies", `${kebab(name)}.ts`), policyTemplate(name), options)
}

/** `src/app/jobs/<name>.ts` */
export function scaffoldJob(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	return scaffoldInto(join("src", "app", "jobs", `${kebab(name)}.ts`), jobTemplate(name), options)
}

/** `src/app/tasks/<name>.ts` */
export function scaffoldTask(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	return scaffoldInto(join("src", "app", "tasks", `${kebab(name)}.ts`), taskTemplate(name), options)
}

/** `src/app/events/<name>.ts` */
export function scaffoldEvent(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	return scaffoldInto(join("src", "app", "events", `${kebab(name)}.ts`), eventTemplate(name), options)
}

/** `src/app/services/<name>.ts` */
export function scaffoldService(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	return scaffoldInto(join("src", "app", "services", `${kebab(name)}.ts`), serviceTemplate(name), options)
}

/** `src/database/seeders/<name>.ts` */
export function scaffoldSeeder(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	return scaffoldInto(join("src", "database", "seeders", `${kebab(name)}.ts`), seederTemplate(name), options)
}

/** `src/database/factories/<name>.ts` */
export function scaffoldFactory(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	return scaffoldInto(join("src", "database", "factories", `${kebab(name)}.ts`), factoryTemplate(name), options)
}

/** `tests/<name>.test.ts` */
export function scaffoldTest(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	return scaffoldInto(join("tests", `${kebab(name)}.test.ts`), testTemplate(name), options)
}

/** `src/database/migrations/<timestamp>_<name>.sql` */
export function scaffoldMigration(name: string, options: ScaffoldOptions = {}): Promise<ScaffoldResult> {
	const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14)
	return scaffoldInto(
		join("src", "database", "migrations", `${stamp}_${kebab(name)}.sql`),
		migrationTemplate(name),
		options,
	)
}

register("make:middleware", {
	description: "scaffold src/app/http/middleware/<name>.ts",
	async handler({ positional }) {
		return report(await scaffoldMiddleware(positional[0] ?? (await text({ message: "middleware name?" }, "middleware"))), "middleware")
	},
})

register("make:policy", {
	description: "scaffold src/app/policies/<name>.ts",
	async handler({ positional }) {
		return report(await scaffoldPolicy(positional[0] ?? (await text({ message: "policy name?" }, "policy"))), "policy")
	},
})

register("make:job", {
	description: "scaffold src/app/jobs/<name>.ts",
	async handler({ positional }) {
		return report(await scaffoldJob(positional[0] ?? (await text({ message: "job name?" }, "job"))), "job")
	},
})

register("make:task", {
	description: "scaffold src/app/tasks/<name>.ts",
	async handler({ positional }) {
		return report(await scaffoldTask(positional[0] ?? (await text({ message: "task name?" }, "task"))), "task")
	},
})

register("make:event", {
	description: "scaffold src/app/events/<name>.ts",
	async handler({ positional }) {
		return report(await scaffoldEvent(positional[0] ?? (await text({ message: "event name?" }, "event"))), "event")
	},
})

register("make:service", {
	description: "scaffold src/app/services/<name>.ts",
	async handler({ positional }) {
		return report(await scaffoldService(positional[0] ?? (await text({ message: "service name?" }, "service"))), "service")
	},
})

register("make:seeder", {
	description: "scaffold src/database/seeders/<name>.ts",
	async handler({ positional }) {
		return report(await scaffoldSeeder(positional[0] ?? (await text({ message: "seeder name?" }, "seeder"))), "seeder")
	},
})

register("make:factory", {
	description: "scaffold src/database/factories/<name>.ts",
	async handler({ positional }) {
		return report(await scaffoldFactory(positional[0] ?? (await text({ message: "factory name?" }, "factory"))), "factory")
	},
})

register("make:test", {
	description: "scaffold tests/<name>.test.ts",
	async handler({ positional }) {
		return report(await scaffoldTest(positional[0] ?? (await text({ message: "test name?" }, "test"))), "test")
	},
})

register("make:migration", {
	description: "scaffold src/database/migrations/<timestamp>_<name>.sql",
	async handler({ positional }) {
		return report(await scaffoldMigration(positional[0] ?? (await text({ message: "migration name?" }, "migration"))), "migration")
	},
})
