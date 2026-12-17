// Reference pipeline board: fixed-width columns on muted surface, card stacks,
// pointer drag/drop plus explicit keyboard move buttons.

import { useState, type ReactNode } from "react";

import { Icon } from "../icons";
import { Badge } from "../primitives/shadcn/badge";
import { Button } from "../primitives/shadcn/button";
import { cn } from "../utils";
import {
  CSS,
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "./dnd-adapter";

export interface BoardColumn<T> {
  readonly id: string;
  readonly title: string;
  readonly items: readonly T[];
  readonly accent?: string;
}

export interface BoardProps<T> {
  readonly columns: readonly BoardColumn<T>[];
  readonly getKey: (item: T) => string;
  readonly renderCard: (item: T) => ReactNode;
  readonly onMove: (key: string, from: string, to: string) => void;
}

export function Board<T>({
  columns,
  getKey,
  renderCard,
  onMove,
}: BoardProps<T>): ReactNode {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  );
  const onDragEnd = (event: DragEndEvent) => {
    const key = String(event.active.id);
    const from = String(event.active.data.current?.["columnId"] ?? "");
    const to = event.over === null ? "" : String(event.over.id);
    if (from !== "" && to !== "" && from !== to) onMove(key, from, to);
  };
  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="flex min-w-0 flex-1 gap-4 overflow-x-auto pb-6">
        {columns.map((column) => (
          <BoardColumnView
            key={column.id}
            column={column}
            getKey={getKey}
            renderCard={renderCard}
            onMove={onMove}
          />
        ))}
      </div>
    </DndContext>
  );
}

function BoardColumnView<T>({
  column,
  getKey,
  renderCard,
  onMove,
}: {
  readonly column: BoardColumn<T>;
  readonly getKey: (item: T) => string;
  readonly renderCard: (item: T) => ReactNode;
  readonly onMove: (key: string, from: string, to: string) => void;
}): ReactNode {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  return (
    <div className="flex w-[340px] min-w-[310px] shrink-0 flex-col rounded-xl bg-muted/40 p-3">
      <div className="mb-3 flex items-center justify-between border-b px-1 pt-1 pb-3">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "size-2.5 rounded-full",
              column.accent ?? "bg-muted-foreground"
            )}
          />
          <h2 className="text-sm font-semibold text-foreground">
            {column.title}
          </h2>
          <Badge variant="outline" className="h-5 px-1.5 text-xs font-medium">
            {column.items.length}
          </Badge>
        </div>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5",
          isOver && "rounded-lg ring-2 ring-ring/40"
        )}
      >
        {column.items.map((item, index) => (
          <BoardCard
            key={getKey(item)}
            id={getKey(item)}
            columnId={column.id}
            index={index}
            columnIndex={column.id}
            onMove={onMove}
          >
            {renderCard(item)}
          </BoardCard>
        ))}
        {column.items.length === 0 && (
          <div className="flex h-32 flex-col items-center justify-center rounded-lg border border-dashed p-4 text-center">
            <p className="text-xs text-muted-foreground">
              No items in {column.title.toLowerCase()}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function BoardCard({
  id,
  columnId,
  index,
  columnIndex,
  onMove,
  children,
}: {
  readonly id: string;
  readonly columnId: string;
  readonly index: number;
  readonly columnIndex: string;
  readonly onMove: (key: string, from: string, to: string) => void;
  readonly children: ReactNode;
}): ReactNode {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id,
      data: { columnId, index },
    });
  const [target, setTarget] = useState("");
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cn(
        "rounded-lg border bg-card p-3 shadow-xs",
        isDragging && "opacity-60"
      )}
      {...listeners}
      {...attributes}
    >
      {children}
      <div className="mt-2 flex items-center gap-1 border-t pt-2">
        <input
          className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-xs"
          placeholder="Move to column…"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          aria-label={`Move ${id} to a column`}
        />
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={`Move ${id} to ${target}`}
          disabled={target === "" || target === columnIndex}
          onClick={() => onMove(id, columnId, target)}
        >
          <Icon name="arrow-right" />
        </Button>
      </div>
    </div>
  );
}
