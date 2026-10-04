import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { scaffoldController, scaffoldModel, scaffoldPage } from "./make.js"
import { kebab, modelTemplate, pageFileName, pageTemplate, pascal, pluralize } from "../templates.js"

const dirs: string[] = []

async function tempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "kwiva-make-"))
	dirs.push(dir)
	return dir
}

afterEach(async () => {
	for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

describe("naming helpers", () => {
	test("pluralize", () => {
		expect(pluralize("post")).toBe("posts")
		expect(pluralize("posts")).toBe("posts")
		expect(pluralize("category")).toBe("categories")
		expect(pluralize("day")).toBe("days")
	})
	test("kebab / pascal", () => {
		expect(kebab("BlogPost")).toBe("blog-post")
		expect(kebab("blogPost")).toBe("blog-post")
		expect(kebab("blog_post")).toBe("blog-post")
		expect(pascal("blog-post")).toBe("BlogPost")
	})
})

describe("scaffoldModel", () => {
	test("writes src/app/models/<name>.ts and never clobbers", async () => {
		const cwd = await tempDir()
		const first = await scaffoldModel("blog-post", { cwd })
		expect(first.created).toBe(true)
		expect(first.path).toBe(join(cwd, "src", "app", "models", "blog-post.ts"))

		const contents = await readFile(first.path, "utf8")
		expect(contents).toContain("import { defineModel } from '@kwiva/data'")
		expect(contents).toContain("defineModel('blog-posts'")
		expect(contents).toContain("id: f.id()")

		const second = await scaffoldModel("blog-post", { cwd })
		expect(second.created).toBe(false)
	})

	test("force overwrites", async () => {
		const cwd = await tempDir()
		await scaffoldModel("todo", { cwd })
		const forced = await scaffoldModel("todo", { cwd, force: true })
		expect(forced.created).toBe(true)
	})
})

describe("scaffoldController", () => {
	test("writes src/app/http/controllers/<name>.ts", async () => {
		const cwd = await tempDir()
		const result = await scaffoldController("blogPost", { cwd })
		expect(result.created).toBe(true)
		expect(result.path).toBe(join(cwd, "src", "app", "http", "controllers", "blog-post.ts"))
		const contents = await readFile(result.path, "utf8")
		expect(contents).toContain("import { defineController } from '@kwiva/http'")
		expect(contents).toContain("defineController('blog-posts'")
	})
})

describe("modelTemplate", () => {
	test("emits a default-exported model", () => {
		expect(modelTemplate("Todo")).toContain("export default defineModel('todos'")
	})
})

describe("scaffoldPage", () => {
	test("writes src/ui/pages/<name>.tsx for a dotted route", async () => {
		const cwd = await tempDir()
		const result = await scaffoldPage("posts.$id", { cwd })
		expect(result.created).toBe(true)
		expect(result.path).toBe(join(cwd, "src", "ui", "pages", "posts.$id.tsx"))
		const contents = await readFile(result.path, "utf8")
		expect(contents).toContain("import { definePage } from '@kwiva/react'")
		expect(contents).toContain("export default definePage(")
	})

	test("pageFileName normalizes route names", () => {
		expect(pageFileName("home")).toBe("home.tsx")
		expect(pageFileName("/posts")).toBe("posts.tsx")
		expect(pageFileName("")).toBe("index.tsx")
		expect(pageTemplate("posts.$id")).toContain("definePage(")
	})
})
