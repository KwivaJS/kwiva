// Structural composite fields: repeatable rows, block builders and wizards.

import type { ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import { Input } from "../primitives/shadcn/input";
import { cn } from "../utils";

export function RepeaterField<T>({
  label,
  items,
  onChange,
  create,
  render,
}: {
  readonly label: string;
  readonly items: readonly T[];
  readonly onChange: (items: T[]) => void;
  readonly create: () => T;
  readonly render: (item: T, index: number) => ReactNode;
}): ReactNode {
  return (
    <fieldset className="grid gap-3">
      <legend className="text-sm font-medium">{label}</legend>
      {items.map((item, index) => (
        <div key={index} className="relative rounded-xl border p-3">
          {render(item, index)}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="absolute top-2 right-2 text-muted-foreground"
            aria-label="Remove row"
            onClick={() => onChange(items.filter((_entry, i) => i !== index))}
          >
            <Icon name="x" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit gap-1.5"
        onClick={() => onChange([...items, create()])}
      >
        <Icon name="plus" />
        Add row
      </Button>
    </fieldset>
  );
}

export function BuilderField({
  label,
  blocks,
  value = [],
  onChange,
}: {
  readonly label: string;
  readonly blocks: readonly string[];
  readonly value?: ReadonlyArray<{ type: string; content: string }>;
  readonly onChange?: (value: Array<{ type: string; content: string }>) => void;
}): ReactNode {
  return (
    <fieldset className="grid gap-3">
      <legend className="text-sm font-medium">{label}</legend>
      {value.map((block, index) => (
        <div key={index} className="rounded-xl border p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {block.type}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Remove block"
              onClick={() =>
                onChange?.(value.filter((_entry, i) => i !== index))
              }
            >
              <Icon name="x" />
            </Button>
          </div>
          <Input
            value={block.content}
            onChange={(event) =>
              onChange?.(
                value.map((entry, i) =>
                  i === index
                    ? { ...entry, content: event.target.value }
                    : entry
                )
              )
            }
          />
        </div>
      ))}
      <div className="flex flex-wrap gap-1">
        {blocks.map((block) => (
          <Button
            key={block}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange?.([...value, { type: block, content: "" }])}
          >
            + {block}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

export function WizardField({
  steps,
  active = 0,
  onStepChange,
}: {
  readonly steps: ReadonlyArray<{
    readonly title: string;
    readonly content: ReactNode;
  }>;
  readonly active?: number;
  readonly onStepChange?: (index: number) => void;
}): ReactNode {
  const current = steps[active];
  return (
    <div className="grid gap-4">
      <ol className="flex flex-wrap items-center gap-2 text-xs">
        {steps.map((step, index) => (
          <li key={step.title} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onStepChange?.(index)}
              aria-current={index === active ? "step" : undefined}
              className={cn(
                "flex size-6 items-center justify-center rounded-full border",
                index === active &&
                  "border-primary bg-primary text-primary-foreground",
                index < active && "border-success text-success"
              )}
            >
              {index + 1}
            </button>
            <span
              className={cn(
                index === active ? "font-medium" : "text-muted-foreground"
              )}
            >
              {step.title}
            </span>
            {index < steps.length - 1 && (
              <span className="h-px w-6 bg-border" />
            )}
          </li>
        ))}
      </ol>
      <div className="rounded-xl border p-4">{current?.content}</div>
      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={active === 0}
          onClick={() => onStepChange?.(active - 1)}
        >
          Back
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={active >= steps.length - 1}
          onClick={() => onStepChange?.(active + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
