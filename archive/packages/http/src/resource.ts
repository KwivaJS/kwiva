// Implicit model binding — Laravel's `Route::model` / scoped binding, folded
// into the controller surface (no new factory). See foundation/04.

import type { RequestContext } from "./context.js"
import type { BeforeHook } from "./lifecycle.js"

/**
 * The minimal model shape required for binding.
 *
 * `@kwiva/data`'s `Model` satisfies this.
 *
 * @see modelBinding
 */
export interface BindableModel {
	/** The model's name (used as the default context key). */
	readonly name: string
	/** Load a row by primary key, throwing a 404-mapped error when missing. */
	findOrFail(id: unknown): Promise<Record<string, unknown>>
}

/** Options for `modelBinding`. */
export interface ModelBindingOptions {
	/** Path param to read (defaults to `"id"`). */
	param?: string
	/** Context key to attach the loaded row to (defaults to the model name). */
	key?: string
	/** Also attach the row under `ctx.resource`. */
	asResource?: boolean
}

/**
 * Build a `beforeHandle` hook that loads a model row from a path param.
 *
 * On success the row is attached to the context (`ctx.<key>` and optionally
 * `ctx.resource`); on miss, `findOrFail` throws a `NOT_FOUND` error that the
 * pipeline renders as a 404.
 *
 * @param model - The bindable model.
 * @param options - Param/key configuration.
 * @returns A guard hook.
 *
 * @example
 * ```ts
 * c.get('/:id', handler, { beforeHandle: modelBinding(Post, { asResource: true }) })
 * ```
 */
export function modelBinding(model: BindableModel, options: ModelBindingOptions = {}): BeforeHook {
	const param = options.param ?? "id"
	const key = options.key ?? model.name
	return async (ctx: RequestContext) => {
		const id = ctx.params[param]
		if (id === undefined) return undefined
		const row = await model.findOrFail(id)
		const target = ctx as unknown as Record<string, unknown>
		target[key] = row
		if (options.asResource === true) target.resource = row
		return undefined
	}
}
