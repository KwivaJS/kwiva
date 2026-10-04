/**
 * @module ui
 *
 * `@kwiva/ui` — the design system on **Mantine 9** (+ **Phosphor** icons).
 * Ships the default look for generated Studio screens and page scaffolds, and
 * re-exports a curated component surface so app code imports only `@kwiva/*`.
 *
 * The data grid is built on **TanStack Table v9** (`useTable` + `tableFeatures`).
 * `mantine-react-table` is a design reference only (it targets Mantine 7).
 */

import { createElement, useState, type ChangeEvent, type ReactNode } from "react"
import {
	MantineProvider,
	createTheme,
	mantineHtmlProps,
	type MantineThemeOverride,
} from "@mantine/core"
import { DatesProvider } from "@mantine/dates"
import { ModalsProvider } from "@mantine/modals"
import { Notifications } from "@mantine/notifications"
import {
	columnFilteringFeature,
	createFilteredRowModel,
	createPaginatedRowModel,
	createSortedRowModel,
	flexRender,
	globalFilteringFeature,
	rowPaginationFeature,
	rowSortingFeature,
	tableFeatures,
	useTable,
	type ColumnDef,
	type PaginationState,
	type SortingState,
} from "@tanstack/react-table"

import { QueryProvider, Outlet, createQueryClient } from "@kwiva/react"

import { Group, Pagination, Stack, Table, TextInput } from "@mantine/core"

/**
 * Inline script body that sets `data-mantine-color-scheme` on `<html>` before
 * hydration — same logic as Mantine's `ColorSchemeScript` but rendered via
 * `dangerouslySetInnerHTML` so React 19 does not warn about a `<script>` in
 * the component tree.
 */
function colorSchemeInitScript(): string {
	return `try{var _c=window.localStorage.getItem("mantine-color-scheme-value");var c=_c==="light"||_c==="dark"||_c==="auto"?_c:"light";var cc=c!=="auto"?c:window.matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light";document.documentElement.setAttribute("data-mantine-color-scheme",cc)}catch(e){}`
}

// ---------------------------------------------------------------------------
// Curated component surface (app code imports only `@kwiva/ui`)
// ---------------------------------------------------------------------------

export {
	Accordion,
	ActionIcon,
	Affix,
	Alert,
	Anchor,
	AppShell,
	Avatar,
	Badge,
	Box,
	Breadcrumbs,
	Burger,
	Button,
	Card,
	Center,
	Checkbox,
	Chip,
	Code,
	Collapse,
	ColorSwatch,
	Container,
	CopyButton,
	Divider,
	Drawer,
	Fieldset,
	FileButton,
	Flex,
	Grid,
	Group,
	Image,
	Indicator,
	Kbd,
	Loader,
	LoadingOverlay,
	List,
	Mark,
	Menu,
	Modal,
	MultiSelect,
	NavLink,
	NumberInput,
	Overlay,
	Paper,
	PasswordInput,
	Pagination,
	Pill,
	Popover,
	Progress,
	Radio,
	Rating,
	ScrollArea,
	SegmentedControl,
	Select,
	SimpleGrid,
	Skeleton,
	Slider,
	Space,
	Stack,
	Stepper,
	Switch,
	Table,
	Tabs,
	TagsInput,
	Text,
	Textarea,
	TextInput,
	ThemeIcon,
	Timeline,
	Title,
	Tooltip,
	UnstyledButton,
	MantineProvider,
	createTheme,
	useMantineColorScheme,
	useMantineTheme,
} from "@mantine/core"
export { useDisclosure, useDebouncedValue, useLocalStorage, useMediaQuery, useElementSize, useHotkeys, useIntersection } from "@mantine/hooks"
export { notifications } from "@mantine/notifications"
export { modals, ModalsProvider } from "@mantine/modals"
export { LineChart, AreaChart, BarChart, DonutChart, PieChart, Sparkline } from "@mantine/charts"

/** The full Phosphor icon set, namespaced. */
export * as Phosphor from "@phosphor-icons/react"

// Re-export the TanStack Table v9 primitives callers need to define columns.
export {
	createColumnHelper,
	flexRender,
	tableFeatures,
	rowSortingFeature,
	columnFilteringFeature,
	globalFilteringFeature,
	rowPaginationFeature,
} from "@tanstack/react-table"
export type { ColumnDef, SortingState, PaginationState }

// Forms: TanStack Form (v1), re-exported so app/Studio code imports only @kwiva/*.
export { useForm } from "@tanstack/react-form"

// ---------------------------------------------------------------------------
// Theme + provider
// ---------------------------------------------------------------------------

/**
 * Define a Kwiva theme (ADR-0019 factory; identity + typing over Mantine's).
 *
 * @param theme - Mantine theme overrides.
 * @returns The theme override.
 */
export function defineTheme(theme: MantineThemeOverride = {}): MantineThemeOverride {
	return theme
}

/** The default Kwiva theme. */
export const kwivaTheme: MantineThemeOverride = defineTheme({
	primaryColor: "indigo",
	defaultRadius: "md",
	fontFamily: "'Public Sans Variable', 'Public Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
})

/** Options for `KwivaProvider`. */
export interface KwivaProviderProps {
	/** Theme overrides (defaults to `kwivaTheme`). */
	theme?: MantineThemeOverride
	/** The Query cache (defaults to a fresh Kwiva client). */
	queryClient?: ReturnType<typeof createQueryClient>
	/** Wrap in `DatesProvider` (default true). */
	withDates?: boolean
	/** Render the notifications portal (default true). */
	withNotifications?: boolean
	/** Wrap in `ModalsProvider` (default true). */
	withModals?: boolean
	/** The app tree. */
	children?: ReactNode
}

/**
 * The root provider: Mantine + (hidden) TanStack Query + dates/modals/notifications.
 *
 * @param props - Theme, query client, and feature toggles.
 */
export function KwivaProvider(props: KwivaProviderProps): ReactNode {
	const theme = createTheme(props.theme ?? kwivaTheme)
	const queryClient = props.queryClient ?? createQueryClient()

	let tree: ReactNode = props.children
	if (props.withModals !== false) tree = createElement(ModalsProvider, null, tree)
	if (props.withDates !== false) {
		tree = createElement(DatesProvider, { settings: { firstDayOfWeek: 1 } }, tree)
	}
	return createElement(
		MantineProvider,
		{ theme },
		createElement(
			QueryProvider,
			{ client: queryClient },
			tree,
			props.withNotifications !== false ? createElement(Notifications) : null,
		),
	)
}

// ---------------------------------------------------------------------------
// Document shell (SSR)
// ---------------------------------------------------------------------------

/** Options for `KwivaDocument`. */
export interface KwivaDocumentProps {
	/** Document title. */
	title?: string
	/** Stylesheet href (e.g. `/assets/mantine.css`). */
	stylesHref?: string
	/** `<html lang>`. */
	lang?: string
	/** The body content (usually `<Outlet/>`). */
	children?: ReactNode
}

/**
 * The SSR document root: `<html {...mantineHtmlProps}><head>…</head><body>…`.
 *
 * Use as the router's root-route component so SSR streams a full document
 * (Mantine's `ColorSchemeScript` avoids the colour-scheme hydration warning).
 *
 * @param props - Title/styles/lang + body.
 */
export function KwivaDocument(props: KwivaDocumentProps): ReactNode {
	return createElement(
		"html",
		{ ...mantineHtmlProps, lang: props.lang ?? "en" },
		createElement(
			"head",
			null,
			createElement("meta", { charSet: "UTF-8" }),
			createElement("meta", { name: "viewport", content: "width=device-width, initial-scale=1.0" }),
			createElement("title", null, props.title ?? "Kwiva"),
			createElement("script", { "data-mantine-script": true, dangerouslySetInnerHTML: { __html: colorSchemeInitScript() } }),
			props.stylesHref !== undefined
				? createElement("link", { rel: "stylesheet", href: props.stylesHref })
				: null,
		),
		createElement("body", null, props.children),
	)
}

/** Options for `KwivaRoot`. */
export interface KwivaRootProps {
	/** Document title. */
	title?: string
	/** `<html lang>`. */
	lang?: string
	/** Stylesheet href (e.g. `/assets/client.css`). */
	stylesHref?: string
	/** Client bundle `src` (e.g. `/assets/client.js`). */
	scriptSrc?: string
	/** Theme overrides. */
	theme?: MantineThemeOverride
	/** The Query cache. */
	queryClient?: ReturnType<typeof createQueryClient>
}

/**
 * The router root-route component: a full document whose `<body>` renders the
 * provider stack around `<Outlet/>`, with `ColorSchemeScript` + styles + the
 * client bundle. Use identically on server and client so hydration matches.
 *
 * @param props - Title/lang/styles/script/theme.
 */
export function KwivaRoot(props: KwivaRootProps): ReactNode {
	return createElement(
		"html",
		{ ...mantineHtmlProps, lang: props.lang ?? "en" },
		createElement(
			"head",
			null,
			createElement("meta", { charSet: "UTF-8" }),
			createElement("meta", { name: "viewport", content: "width=device-width, initial-scale=1.0" }),
			createElement("title", null, props.title ?? "Kwiva"),
			createElement("script", { "data-mantine-script": true, dangerouslySetInnerHTML: { __html: colorSchemeInitScript() } }),
			props.stylesHref !== undefined
				? createElement("link", { rel: "stylesheet", href: props.stylesHref })
				: null,
		),
		createElement(
			"body",
			null,
			createElement(
				KwivaProvider,
				{ theme: props.theme, queryClient: props.queryClient },
				createElement(Outlet),
			),
			props.scriptSrc !== undefined
				? createElement("script", { type: "module", src: props.scriptSrc })
				: null,
		),
	)
}

// ---------------------------------------------------------------------------
// DataTable (TanStack Table v9)
// ---------------------------------------------------------------------------

/**
 * The TanStack Table v9 feature set used by `DataTable`: sorting, column +
 * global filtering, and pagination. Callers define typed columns with
 * `createColumnHelper<DataTableFeatures, T>()`.
 */
export const dataTableFeatures = tableFeatures({
	rowSortingFeature,
	columnFilteringFeature,
	globalFilteringFeature,
	rowPaginationFeature,
	filteredRowModel: createFilteredRowModel(),
	sortedRowModel: createSortedRowModel(),
	paginatedRowModel: createPaginatedRowModel(),
})

/** The table-features type for `DataTable` column definitions. */
export type DataTableFeatures = typeof dataTableFeatures

/** Options for `DataTable`. */
export interface DataTableProps<TData extends object> {
	/** The rows. */
	data: TData[]
	/**
	 * Column definitions — build them with
	 * `createColumnHelper<DataTableFeatures, TData>()` (typed) or plain
	 * TanStack `ColumnDef` objects.
	 */
	columns: ReadonlyArray<unknown>
	/** Rows per page (default 10). */
	pageSize?: number
	/** Show a global search box. */
	withGlobalFilter?: boolean
	/** Minimum table width (px). */
	minWidth?: number
	/** Empty-state text. */
	emptyText?: string
}

/** Loose view of the v9 table instance used for rendering. */
interface DataTableInstance {
	getHeaderGroups(): Array<{
		id: string
		headers: Array<{
			id: string
			column: {
				columnDef: { header: unknown }
				getCanSort(): boolean
				getToggleSortingHandler(): ((event: unknown) => void) | undefined
			}
			getContext(): unknown
		}>
	}>
	getRowModel(): {
		rows: Array<{
			id: string
			getAllCells(): Array<{ id: string; column: { columnDef: { cell: unknown } }; getContext(): unknown }>
		}>
	}
	getAllColumns(): unknown[]
	getPageCount(): number
	setPageIndex(index: number): void
}

/**
 * A Mantine-styled data grid (sorting, global filter, pagination) over
 * TanStack Table v9.
 *
 * @param props - Data, columns, and presentation options.
 */
export function DataTable<TData extends object>(props: DataTableProps<TData>): ReactNode {
	const [sorting, setSorting] = useState<SortingState>([])
	const [globalFilter, setGlobalFilter] = useState("")
	const [pagination, setPagination] = useState<PaginationState>({
		pageIndex: 0,
		pageSize: props.pageSize ?? 10,
	})

	const table = useTable({
		features: dataTableFeatures,
		columns: props.columns as never,
		data: props.data as never,
		state: { sorting, globalFilter, pagination },
		onSortingChange: setSorting as never,
		onGlobalFilterChange: setGlobalFilter as never,
		onPaginationChange: setPagination as never,
	} as never) as unknown as DataTableInstance

	const headerGroups = table.getHeaderGroups()
	const rows = table.getRowModel().rows
	const columnCount = table.getAllColumns().length

	return createElement(
		Stack,
		null,
		props.withGlobalFilter === true
			? createElement(TextInput, {
					placeholder: "Search…",
					value: globalFilter,
					onChange: (event: ChangeEvent<HTMLInputElement>) => setGlobalFilter(event.currentTarget.value),
				})
			: null,
		createElement(
			Table,
			{
				highlightOnHover: true,
				striped: true,
				withTableBorder: true,
				style: props.minWidth !== undefined ? { minWidth: props.minWidth } : undefined,
			},
			createElement(
				Table.Thead,
				null,
				...headerGroups.map((group) =>
					createElement(
						Table.Tr,
						{ key: group.id },
						...group.headers.map((header) =>
							createElement(
								Table.Th,
								{
									key: header.id,
									style: { cursor: header.column.getCanSort() ? "pointer" : "default" },
									onClick: header.column.getToggleSortingHandler() as never,
								},
								flexRender(header.column.columnDef.header as never, header.getContext() as never),
							),
						),
					),
				),
			),
			createElement(
				Table.Tbody,
				null,
				rows.length === 0
					? createElement(
							Table.Tr,
							null,
							createElement(Table.Td, { colSpan: columnCount }, props.emptyText ?? "No data"),
						)
					: rows.map((row) =>
							createElement(
								Table.Tr,
								{ key: row.id },
								...row
									.getAllCells()
									.map((cell) =>
										createElement(
											Table.Td,
											{ key: cell.id },
											flexRender(cell.column.columnDef.cell as never, cell.getContext() as never),
										),
									),
							),
						),
			),
		),
		createElement(
			Group,
			{ justify: "flex-end" },
			createElement(Pagination, {
				total: Math.max(1, table.getPageCount()),
				value: pagination.pageIndex + 1,
				onChange: (page: number) => table.setPageIndex(page - 1),
			}),
		),
	)
}
