// @kwiva/ui — Mantine provider/document + DataTable (TanStack Table v9).

import { expect, test } from "bun:test"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { Button } from "@mantine/core"

import {
	DataTable,
	KwivaDocument,
	KwivaProvider,
	createColumnHelper,
	dataTableFeatures,
	defineTheme,
	kwivaTheme,
} from "./index.js"

// Mantine's color-scheme hooks probe matchMedia; shim it for SSR tests.
if (typeof globalThis.matchMedia !== "function") {
	;(globalThis as unknown as { matchMedia: unknown }).matchMedia = () => ({
		matches: false,
		media: "",
		onchange: null,
		addEventListener: () => {},
		removeEventListener: () => {},
		addListener: () => {},
		removeListener: () => {},
		dispatchEvent: () => false,
	})
}

interface Row {
	name: string
	qty: number
}

const helper = createColumnHelper<typeof dataTableFeatures, Row>()
const columns = [
	helper.accessor("name", { header: "Name" }),
	helper.accessor("qty", { header: "Qty" }),
]

test("defineTheme returns the theme override", () => {
	expect(defineTheme({ primaryColor: "red" }).primaryColor).toBe("red")
	expect(kwivaTheme.primaryColor).toBe("indigo")
})

test("KwivaProvider renders Mantine components", () => {
	const html = renderToString(createElement(KwivaProvider, null, createElement(Button as never, null, "Hello Kwiva")))
	expect(html).toContain("Hello Kwiva")
})

test("KwivaDocument renders a full document with the stylesheet", () => {
	const html = renderToString(
		createElement(KwivaDocument, { title: "Kwiva App", stylesHref: "/assets/mantine.css" }, createElement("main", null, "body")),
	)
	expect(html).toContain("<html")
	expect(html).toContain("<head")
	expect(html).toContain("Kwiva App")
	expect(html).toContain("/assets/mantine.css")
	expect(html).toContain("body")
})

test("DataTable renders headers and rows", () => {
	const data: Row[] = [
		{ name: "alpha", qty: 1 },
		{ name: "beta", qty: 2 },
	]
	const html = renderToString(
		createElement(
			KwivaProvider,
			null,
			createElement(DataTable, { data, columns, withGlobalFilter: true }),
		),
	)
	expect(html).toContain("Name")
	expect(html).toContain("Qty")
	expect(html).toContain("alpha")
	expect(html).toContain("beta")
})
