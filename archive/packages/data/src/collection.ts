// `KwivaCollection` — an Eloquent-style collection that stays drop-in
// compatible with plain arrays. See docs/framework/foundation/03.
//
// The class extends `Array`, so `instanceof Array`, indexing, spread, and
// `Array.isArray` all keep working. Higher-order helpers return new
// `KwivaCollection`s so chains stay fluent.

/**
 * A key accessor: either a property name or a function deriving the key.
 *
 * @typeParam T - The element type.
 *
 * @see KwivaCollection.keyBy
 */
export type CollectionKey<T> = keyof T | ((item: T, index: number) => string | number)

function resolveKey<T>(key: CollectionKey<T>, item: T, index: number): string | number {
	if (typeof key === "function") return (key as (item: T, index: number) => string | number)(item, index)
	return String(item[key])
}

function valueAt<T>(item: T, path: string): unknown {
	if (item === null || item === undefined) return undefined
	let cursor: unknown = item
	for (const segment of path.split(".")) {
		if (cursor === null || cursor === undefined) return undefined
		cursor = (cursor as Record<string, unknown>)[segment]
	}
	return cursor
}

/**
 * An array subclass with Eloquent-grade collection helpers.
 *
 * Construct with `collect(items)` or from a query result via `Model.get()`.
 * Every transformation returns a fresh `KwivaCollection`.
 *
 * @typeParam T - The element type.
 *
 * @example
 * ```ts
 * const published = collect(posts)
 *   .filter((p) => p.status === "published")
 *   .sortBy("createdAt")
 *   .pluck("title")
 * ```
 *
 * @see collect
 */
export class KwivaCollection<T = unknown> extends Array<T> {
	/** Keep `map`/`filter` producing plain arrays internally; we wrap explicitly. */
	public static get [Symbol.species](): ArrayConstructor {
		return Array
	}

	/**
	 * Build a collection from an iterable or array-like value.
	 *
	 * Named `wrap` (not `from`) so it does not conflict with the inherited
	 * `Array.from` static overloads.
	 *
	 * @param items - The source items.
	 * @returns A new `KwivaCollection`.
	 */
	static wrap<T>(items: Iterable<T> | ArrayLike<T>): KwivaCollection<T> {
		return new KwivaCollection<T>(...Array.from(items))
	}

	/**
	 * Return the item at `index`, or `undefined`.
	 *
	 * @param index - Zero-based index.
	 */
	at(index: number): T | undefined {
		return this[index]
	}

	/**
	 * Map each item, returning a new collection.
	 *
	 * @param fn - The mapper.
	 */
	override map<U>(fn: (item: T, index: number, array: T[]) => U, thisArg?: unknown): KwivaCollection<U> {
		const out = Array.prototype.map.call(this, fn, thisArg) as U[]
		return new KwivaCollection<U>(...out)
	}

	/**
	 * Keep only items matching `fn`.
	 *
	 * @param fn - The predicate.
	 */
	override filter<S extends T>(
		fn: (item: T, index: number, array: T[]) => item is S,
		thisArg?: unknown,
	): KwivaCollection<S>
	override filter(fn: (item: T, index: number, array: T[]) => unknown, thisArg?: unknown): KwivaCollection<T>
	override filter(fn: (item: T, index: number, array: T[]) => unknown, thisArg?: unknown): KwivaCollection<T> {
		const out = Array.prototype.filter.call(this, fn, thisArg) as T[]
		return new KwivaCollection<T>(...out)
	}

	/**
	 * Iterate without returning a value (chain-breaking terminal).
	 *
	 * @param fn - The visitor.
	 */
	each(fn: (item: T, index: number) => void): this {
		this.forEach(fn)
		return this
	}

	/**
	 * Reduce the collection to a single value.
	 *
	 * @param fn - The reducer.
	 * @param initial - The initial accumulator.
	 */
	override reduce(fn: (carry: T, item: T, index: number, array: T[]) => T): T
	override reduce(fn: (carry: T, item: T, index: number, array: T[]) => T, initial: T): T
	override reduce<U>(fn: (carry: U, item: T, index: number, array: T[]) => U, initial: U): U
	override reduce<U>(fn: (carry: U, item: T, index: number, array: T[]) => U, initial?: U): U {
		const reducer = fn as unknown as (previousValue: unknown, currentValue: T, currentIndex: number, array: T[]) => unknown
		return Array.prototype.reduce.call(this, reducer, initial) as U
	}

	/**
	 * Extract a single field from every item.
	 *
	 * @param key - Dotted key path.
	 * @returns A collection of the extracted values.
	 */
	pluck<U = unknown>(key: string): KwivaCollection<U> {
		return new KwivaCollection<U>(...this.map((item) => valueAt(item, key) as U))
	}

	/**
	 * Index the items by a key.
	 *
	 * @param key - Key accessor.
	 * @returns A plain record keyed by the derived key.
	 */
	keyBy(key: CollectionKey<T>): Record<string | number, T> {
		const out: Record<string | number, T> = {}
		this.forEach((item, index) => {
			out[resolveKey(key, item, index)] = item
		})
		return out
	}

	/**
	 * Group the items by a key.
	 *
	 * @param key - Key accessor.
	 * @returns A record of collections keyed by the derived key.
	 */
	groupBy(key: CollectionKey<T>): Record<string | number, KwivaCollection<T>> {
		const out: Record<string | number, KwivaCollection<T>> = {}
		this.forEach((item, index) => {
			const group = resolveKey(key, item, index)
			;(out[group] ??= new KwivaCollection<T>()).push(item)
		})
		return out
	}

	/**
	 * Count items per distinct key.
	 *
	 * @param key - Key accessor.
	 */
	countBy(key: CollectionKey<T>): Record<string | number, number> {
		const out: Record<string | number, number> = {}
		this.forEach((item, index) => {
			const group = resolveKey(key, item, index)
			out[group] = (out[group] ?? 0) + 1
		})
		return out
	}

	/**
	 * Sort by a key path (stable).
	 *
	 * @param key - Dotted key path or comparator.
	 * @param direction - `"asc"` (default) or `"desc"`.
	 */
	sortBy(key: string, direction: "asc" | "desc" = "asc"): KwivaCollection<T> {
		const sign = direction === "desc" ? -1 : 1
		const sorted = Array.from(this as unknown as T[]).sort((a, b) => {
			const left = valueAt(a, key)
			const right = valueAt(b, key)
			if (left === right) return 0
			if (left === undefined || left === null) return 1
			if (right === undefined || right === null) return -1
			return left > right ? sign : -sign
		})
		return new KwivaCollection<T>(...sorted)
	}

	/** Sort by a key path, descending. */
	sortByDesc(key: string): KwivaCollection<T> {
		return this.sortBy(key, "desc")
	}

	/** Reverse the order. */
	reverse(): KwivaCollection<T> {
		return new KwivaCollection<T>(...Array.from(this as unknown as T[]).reverse())
	}

	/**
	 * Remove duplicate items.
	 *
	 * @param key - Optional key accessor; when omitted items are compared by identity.
	 */
	unique(key?: CollectionKey<T>): KwivaCollection<T> {
		const seen = new Set<unknown>()
		const out: T[] = []
		this.forEach((item, index) => {
			const marker = key === undefined ? item : resolveKey(key, item, index)
			if (seen.has(marker)) return
			seen.add(marker)
			out.push(item)
		})
		return new KwivaCollection<T>(...out)
	}

	/** Whether any item satisfies `fn`. */
	contains(fn: (item: T) => boolean): boolean {
		return this.some(fn)
	}

	/** Sum a numeric key (or the items themselves when `key` is omitted). */
	sum(key?: string): number {
		return this.reduce<number>(
			(carry, item) => carry + Number(key === undefined ? item : valueAt(item, key) ?? 0),
			0,
		)
	}

	/** Average of a numeric key (or the items themselves). */
	avg(key?: string): number {
		return this.length === 0 ? 0 : this.sum(key) / this.length
	}

	/** First item for which `key` equals `value` (or matches a predicate). */
	firstWhere(key: CollectionKey<T>, value?: unknown): T | undefined {
		if (typeof key === "function") return this.find((item, index) => Boolean(key(item, index)))
		return this.find((item) => (item as Record<string, unknown>)[key as string] === value)
	}

	/** Return a plain array copy (Eloquent `toArray`). */
	toArray(): T[] {
		return Array.from(this as unknown as T[])
	}

	/** Serialize as a JSON array. */
	toJSON(): T[] {
		return this.toArray()
	}

	/** Return the underlying array (alias of `toArray`). */
	all(): T[] {
		return this.toArray()
	}
}

/**
 * Wrap an iterable in a `KwivaCollection`.
 *
 * @param items - The source items.
 * @returns A new collection.
 *
 * @see KwivaCollection
 */
export function collect<T>(items: Iterable<T> = []): KwivaCollection<T> {
	return KwivaCollection.wrap(items)
}
