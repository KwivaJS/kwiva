// Minimal scaffolding templates for the `make:*` generators (B005/B007).
// Kept as code (not files) so they bundle with the CLI and are unit-testable.

import { kebabCase, pascalCase } from "scule"

/** `posts` from `Post`/`post` — a deliberately simple pluralizer for the
 * default naming convention (lowercase plural models). */
export function pluralize(name: string): string {
	const base = name.trim()
	if (base.length === 0) return base
	if (base.endsWith("s")) return base
	if (base.endsWith("y") && !/[aeiou]y$/.test(base)) return `${base.slice(0, -1)}ies`
	return `${base}s`
}

/** `blog-post` / `blogPost` / `BlogPost` → `blog-post` (`scule`). */
export function kebab(name: string): string {
	return kebabCase(name.trim())
}

/** `blog-post` / `blog_post` → `BlogPost` (`scule`). */
export function pascal(name: string): string {
	return pascalCase(name.trim())
}

/** `posts` model scaffold (one file in `src/app/models/`). */
export function modelTemplate(name: string): string {
	const resource = pluralize(kebab(name))
	return `import { defineModel } from '@kwiva/data'

export default defineModel('${resource}', (f) => ({
\tid: f.id(),
}), { timestamps: true })
`
}

/** `posts` controller scaffold (one file in `src/app/http/controllers/`). */
export function controllerTemplate(name: string): string {
	const resource = pluralize(kebab(name))
	return `import { defineController } from '@kwiva/http'

export default defineController('${resource}', (c) => ({
\tlist: c.get('/', async () => ({ data: [] })),
}))
`
}

/**
 * Convert a route name to a page filename fragment.
 *
 * `posts.$id` → `posts.$id.tsx`; `home` → `home.tsx`; `index` → `index.tsx`.
 *
 * @param name - The page route name.
 * @returns The page filename.
 */
export function pageFileName(name: string): string {
	const trimmed = name.trim().replace(/^\/+/, "")
	if (trimmed.length === 0) return "index.tsx"
	return `${trimmed}.tsx`
}

/** `posts.$id` page scaffold (one file in `src/ui/pages/`). */
export function pageTemplate(name: string): string {
	const component = pascal(name.replace(/[.$]/g, "-")) || "Page"
	return `import { definePage } from '@kwiva/react'

export default definePage({
\tloader: async ({ params }) => ({ id: params.id }),
\thead: ({ loaderData }) => ({ title: '${component}' }),
\tcomponent: ${component},
})

function ${component}() {
\treturn <main>${component}</main>
}
`
}

/** `auth` middleware scaffold (`src/app/http/middleware/`). */
export function middlewareTemplate(name: string): string {
	const key = kebab(name)
	return `import { defineMiddleware } from '@kwiva/http'

export default defineMiddleware('${key}', {
\tonRequest: () => {},
})
`
}

/** `posts.publish` policy scaffold (`src/app/policies/`). */
export function policyTemplate(name: string): string {
	const key = kebab(name)
	return `import { error } from '@kwiva/http'

export default async function ${pascal(name) || 'Policy'}(ctx, action) {
\tvoid ctx
\tvoid action
\treturn true
}
`
}

/** `send-welcome` job scaffold (`src/app/jobs/`). */
export function jobTemplate(name: string): string {
	const key = kebab(name)
	return `// ${key} job — dispatched via the queue (see docs/framework/data/03).
export default async function handle(payload, ctx) {
\tvoid payload
\tvoid ctx
}
`
}

/** `cleanup` task scaffold (`src/app/tasks/`). */
export function taskTemplate(name: string): string {
	const key = kebab(name)
	return `// ${key} task — runs via the scheduler or \`kwiva task:run\`.
export default async function task({ payload, logger }) {
\tvoid payload
\tlogger?.info('${key} done')
\treturn {}
}
`
}

/** `signed-in` event scaffold (`src/app/events/`). */
export function eventTemplate(name: string): string {
	const key = kebab(name)
	return `// ${key} event — emitted inline; delivered via the outbox (see data/03).
export default { name: '${key}' }
`
}

/** `billing` service scaffold (`src/app/services/`). */
export function serviceTemplate(name: string): string {
	const key = kebab(name)
	return `// ${key} service — a stateless helper composed into providers.
export default function ${pascal(name) || 'Service'}() {
\treturn {}
}
`
}

/** `users` seeder scaffold (`src/database/seeders/`). */
export function seederTemplate(name: string): string {
	const key = kebab(name)
	return `import { defineSeeder, runSeed, schemaFromModels } from '@kwiva/data'

export default defineSeeder('${key}', async ({ db, schema }) => {
\tvoid schemaFromModels
\tvoid runSeed
\tvoid db
})
`
}

/** `posts` factory scaffold (`src/database/factories/`). */
export function factoryTemplate(name: string): string {
	const component = pascal(name) || 'Model'
	return `import { defineFactory } from '@kwiva/testing'
import ${component} from '../../app/models/${kebab(name)}.js'

export default defineFactory(${component}, (f) => ({
\tname: f.sentence(),
}))
`
}

/** `todos` test scaffold (`tests/`). */
export function testTemplate(name: string): string {
	const key = kebab(name)
	return `import { expect, test } from 'bun:test'

test('${key}', () => {
\texpect(true).toBe(true)
})
`
}

/** `add-status` SQL migration scaffold (`src/database/migrations/`). */
export function migrationTemplate(name: string): string {
	return `-- ${kebab(name)}\n\n-- up\n\n\n-- down\n`
}
