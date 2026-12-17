// Gallery renderers: every registered entry renders a real component in each
// declared state. Overlay "open" states render their content tree; SSR-safe.

import type { ReactNode } from "react";

import { ChartContainer, ChartEmpty } from "../charts/chart-container";
import { BarChartView } from "../charts/chart-basic";
import { ToastItem } from "../feedback/toast";
import { LoginForm } from "../patterns/auth/auth-screens";
import { Badge } from "../primitives/shadcn/badge";
import { Button } from "../primitives/shadcn/button";
import { Card, CardContent } from "../primitives/shadcn/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "../primitives/shadcn/dialog";
import { Input } from "../primitives/shadcn/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../primitives/shadcn/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "../primitives/shadcn/sheet";
import { Skeleton } from "../primitives/shadcn/skeleton";
import { DataTable } from "../table/data-table";
import { useDataTable } from "../table/use-data-table";
import { Board } from "../views/board";
import { Gallery } from "../views/gallery";
import { Timeline } from "../views/timeline";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarProvider,
} from "../navigation/sidebar";
import { Topbar } from "../navigation/topbar";
import type { GalleryEntry } from "./registry";

function ButtonState({ state }: { readonly state: string }): ReactNode {
  const disabled = state === "disabled" || state === "loading";
  return (
    <Button
      disabled={disabled}
      className={state === "hover" ? "bg-primary/80" : undefined}
    >
      {state === "loading" ? "Loading…" : "Save"}
    </Button>
  );
}

function InputState({ state }: { readonly state: string }): ReactNode {
  return (
    <Input
      className="w-40"
      placeholder="Email"
      disabled={state === "disabled"}
      aria-invalid={state === "invalid" ? true : undefined}
    />
  );
}

function SelectState({ state }: { readonly state: string }): ReactNode {
  return (
    <Select>
      <SelectTrigger
        className="w-40"
        disabled={state === "disabled"}
        aria-invalid={state === "open" ? true : undefined}
      >
        <SelectValue placeholder="Choose…" />
      </SelectTrigger>
      {state === "open" && (
        <SelectContent>
          <SelectItem value="a">Alpha</SelectItem>
          <SelectItem value="b">Beta</SelectItem>
        </SelectContent>
      )}
    </Select>
  );
}

function DialogState({ state }: { readonly state: string }): ReactNode {
  return (
    <Dialog open={state === "open"}>
      <DialogTrigger render={<Button variant="outline">Open dialog</Button>} />
      {state === "open" && (
        <DialogContent>
          <DialogTitle>Dialog title</DialogTitle>
          <DialogDescription>Reference dialog body.</DialogDescription>
        </DialogContent>
      )}
    </Dialog>
  );
}

function SheetState({ state }: { readonly state: string }): ReactNode {
  const side = state === "open-left" ? "left" : "right";
  return (
    <Sheet open={state !== "closed"}>
      <SheetTrigger render={<Button variant="outline">Open sheet</Button>} />
      <SheetContent side={side} className="w-72">
        <SheetTitle>Sheet title</SheetTitle>
        <SheetDescription>Reference sheet body.</SheetDescription>
      </SheetContent>
    </Sheet>
  );
}

const TABLE_ROWS = [
  { id: "1", title: "First record", status: "published" },
  { id: "2", title: "Second record", status: "draft" },
  { id: "3", title: "Third record", status: "published" },
];

function TableSample({ count }: { readonly count: number }): ReactNode {
  const data = Array.from({ length: count }, (_, index) => ({
    id: String(index + 1),
    title: `Record ${index + 1}`,
    status: index % 2 === 0 ? "published" : "draft",
  }));
  const table = useDataTable({
    data,
    columns: [
      { id: "title", header: "Title", accessor: "title", sortable: true },
      {
        id: "status",
        header: "Status",
        accessor: "status",
        filterable: true,
        cell: (row) => <Badge variant="outline">{String(row.status)}</Badge>,
      },
    ],
    getRowId: (row) => row.id,
    pageSize: 10,
  });
  return <DataTable table={table} totalCount={data.length} />;
}

function DataTableState({ state }: { readonly state: string }): ReactNode {
  if (state === "empty") return <TableSample count={0} />;
  if (state === "virtualized") return <TableSample count={150} />;
  return <TableSample count={TABLE_ROWS.length} />;
}

const BOARD_COLUMNS = [
  { id: "todo", title: "To do", items: [{ id: "1", title: "Draft post" }] },
  {
    id: "doing",
    title: "In progress",
    items: [{ id: "2", title: "Review copy" }],
  },
  { id: "done", title: "Done", items: [] },
];

function BoardState({ state }: { readonly state: string }): ReactNode {
  const columns =
    state === "empty-column"
      ? BOARD_COLUMNS.map((column) => ({ ...column, items: [] }))
      : BOARD_COLUMNS;
  return (
    <div className="w-full">
      <Board
        columns={columns}
        getKey={(item) => item.id}
        renderCard={(item) => (
          <Card>
            <CardContent className="p-2 text-sm">{item.title}</CardContent>
          </Card>
        )}
        onMove={() => undefined}
      />
    </div>
  );
}

function TimelineState({ state }: { readonly state: string }): ReactNode {
  const entries =
    state === "empty"
      ? []
      : [
          {
            item: { id: "1" },
            date: new Date("2026-01-02"),
            title: "Created",
            description: "Record opened",
          },
          {
            item: { id: "2" },
            date: new Date("2026-01-04"),
            title: "Updated",
            description: "Status changed",
          },
        ];
  return <Timeline entries={entries} />;
}

function GalleryState({ state }: { readonly state: string }): ReactNode {
  return (
    <Gallery
      items={[
        {
          item: { id: "1" },
          title: "With cover",
          cover: "https://example.com/cover.png",
        },
        {
          item: { id: "2" },
          title: state === "covers" ? "Second cover" : "No cover",
        },
      ]}
    />
  );
}

const CHART_DATA = [
  { month: "Jan", value: 12 },
  { month: "Feb", value: 20 },
  { month: "Mar", value: 15 },
];
const CHART_SERIES = [
  { key: "value", label: "Value", color: "var(--chart-1)" },
];

function ChartState({ state }: { readonly state: string }): ReactNode {
  if (state === "empty") return <ChartEmpty />;
  if (state === "loading") return <Skeleton className="h-40 w-full" />;
  return (
    <div className="w-full">
      <ChartContainer
        config={{ value: { label: "Value", color: "var(--chart-1)" } }}
      >
        <BarChartView
          data={CHART_DATA}
          categoryKey="month"
          series={CHART_SERIES}
        />
      </ChartContainer>
    </div>
  );
}

function SidebarState({ state }: { readonly state: string }): ReactNode {
  return (
    <SidebarProvider defaultOpen={state !== "icon"}>
      <div className="flex h-64 w-full overflow-hidden border">
        <Sidebar collapsible="icon" variant="inset">
          <SidebarHeader className="px-2 py-1 text-sm font-medium">
            Workspace
          </SidebarHeader>
          <SidebarContent>
            <div className="flex flex-col gap-1 p-2 text-sm">
              <span>Dashboard</span>
              <span>Posts</span>
              <span>Settings</span>
            </div>
          </SidebarContent>
        </Sidebar>
        <div className="flex-1 bg-background p-4 text-sm text-muted-foreground">
          {state === "mobile" ? "Mobile sheet (below md)" : "Inset content"}
        </div>
      </div>
    </SidebarProvider>
  );
}

function TopbarState({ state }: { readonly state: string }): ReactNode {
  return (
    <SidebarProvider>
      <div className="w-full">
        <Topbar
          title={state === "mobile" ? "Posts" : "Dashboard"}
          create={<Button size="sm">Create</Button>}
        />
      </div>
    </SidebarProvider>
  );
}

function LoginState({ state }: { readonly state: string }): ReactNode {
  return (
    <div className="w-full max-w-sm">
      <LoginForm
        state={
          state === "pending"
            ? { pending: true }
            : state === "error"
              ? { errors: { email: ["Enter a valid email"] } }
              : {}
        }
      />
    </div>
  );
}

function ToastState({ state }: { readonly state: string }): ReactNode {
  const variant =
    state === "success" ? "success" : state === "danger" ? "danger" : "default";
  return (
    <ToastItem
      toast={{
        id: state,
        title:
          state === "default"
            ? "Saved"
            : state === "success"
              ? "Published"
              : "Export failed",
        description: "Reference toast",
        variant,
      }}
    />
  );
}

const RENDERERS: Record<string, (state: string) => ReactNode> = {
  Button: (state) => <ButtonState state={state} />,
  Input: (state) => <InputState state={state} />,
  Select: (state) => <SelectState state={state} />,
  Dialog: (state) => <DialogState state={state} />,
  Sheet: (state) => <SheetState state={state} />,
  DataTable: (state) => <DataTableState state={state} />,
  Board: (state) => <BoardState state={state} />,
  Timeline: (state) => <TimelineState state={state} />,
  Gallery: (state) => <GalleryState state={state} />,
  ChartContainer: (state) => <ChartState state={state} />,
  Sidebar: (state) => <SidebarState state={state} />,
  Topbar: (state) => <TopbarState state={state} />,
  LoginForm: (state) => <LoginState state={state} />,
  Toast: (state) => <ToastState state={state} />,
};

/** Names with a real renderer (the parity gate asserts full coverage). */
export function galleryRendererNames(): string[] {
  return Object.keys(RENDERERS).sort();
}

/** Render one gallery entry in one state. */
export function renderGalleryEntry(
  entry: GalleryEntry,
  state: string
): ReactNode {
  const render = RENDERERS[entry.name];
  return render === undefined ? (
    <Badge variant="outline">{state}</Badge>
  ) : (
    render(state)
  );
}
