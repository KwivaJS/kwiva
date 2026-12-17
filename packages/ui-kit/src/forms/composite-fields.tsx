// Composite fields: multi-select, combobox, radio cards, checkbox list,
// address, repeater, builder and wizard.

import { useState, type ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import { Checkbox } from "../primitives/shadcn/checkbox";
import { Input } from "../primitives/shadcn/input";
import { Label } from "../primitives/shadcn/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../primitives/shadcn/popover";
import { cn } from "../utils";
import { Field } from "./field";

export interface Option {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
}

export function MultiSelectField({
  label,
  options,
  value = [],
  onChange,
  id = "field-multi",
}: {
  readonly label: string;
  readonly options: readonly Option[];
  readonly value?: readonly string[];
  readonly onChange?: (value: string[]) => void;
  readonly id?: string;
}): ReactNode {
  const toggle = (option: string) =>
    onChange?.(
      value.includes(option)
        ? value.filter((item) => item !== option)
        : [...value, option]
    );
  return (
    <Field id={id} label={label}>
      <Popover>
        <PopoverTrigger
          render={
            <button
              type="button"
              id={id}
              className="flex h-8 w-full items-center justify-between rounded-lg border border-input px-2.5 text-sm"
            >
              <span className="truncate">
                {value.length === 0
                  ? "Select…"
                  : value
                      .map(
                        (item) =>
                          options.find((option) => option.value === item)
                            ?.label ?? item
                      )
                      .join(", ")}
              </span>
              <Icon name="chevron-up-down" className="opacity-50" />
            </button>
          }
        />
        <PopoverContent align="start" className="w-64 p-2">
          {options.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
            >
              <Checkbox
                checked={value.includes(option.value)}
                onCheckedChange={() => toggle(option.value)}
              />
              {option.label}
            </label>
          ))}
        </PopoverContent>
      </Popover>
    </Field>
  );
}

export function ComboboxField({
  label,
  options,
  value,
  onChange,
  id = "field-combobox",
}: {
  readonly label: string;
  readonly options: readonly Option[];
  readonly value?: string;
  readonly onChange?: (value: string) => void;
  readonly id?: string;
}): ReactNode {
  return (
    <Field id={id} label={label}>
      <Input
        id={id}
        list={`${id}-options`}
        value={value ?? ""}
        onChange={(event) => onChange?.(event.target.value)}
      />
      <datalist id={`${id}-options`}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </datalist>
    </Field>
  );
}

export function RadioCardsField({
  label,
  options,
  value,
  onChange,
}: {
  readonly label: string;
  readonly options: readonly Option[];
  readonly value?: string;
  readonly onChange?: (value: string) => void;
}): ReactNode {
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange?.(option.value)}
            className={cn(
              "rounded-xl border p-3 text-left transition-colors hover:bg-muted/50",
              value === option.value && "border-primary ring-1 ring-primary"
            )}
          >
            <p className="text-sm font-medium">{option.label}</p>
            {option.description !== undefined && (
              <p className="text-xs text-muted-foreground">
                {option.description}
              </p>
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function CheckboxListField({
  label,
  options,
  value = [],
  onChange,
}: {
  readonly label: string;
  readonly options: readonly Option[];
  readonly value?: readonly string[];
  readonly onChange?: (value: string[]) => void;
}): ReactNode {
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">{label}</legend>
      {options.map((option) => (
        <div key={option.value} className="flex items-center gap-2">
          <Checkbox
            id={`check-${option.value}`}
            checked={value.includes(option.value)}
            onCheckedChange={() =>
              onChange?.(
                value.includes(option.value)
                  ? value.filter((item) => item !== option.value)
                  : [...value, option.value]
              )
            }
          />
          <Label htmlFor={`check-${option.value}`} className="font-normal">
            {option.label}
          </Label>
        </div>
      ))}
    </fieldset>
  );
}

export interface AddressValue {
  readonly line1: string;
  readonly line2?: string;
  readonly city: string;
  readonly region?: string;
  readonly postalCode?: string;
  readonly country: string;
}

export function AddressField({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value?: Partial<AddressValue>;
  readonly onChange?: (value: AddressValue) => void;
}): ReactNode {
  const update = (patch: Partial<AddressValue>) =>
    onChange?.({
      line1: value?.line1 ?? "",
      city: value?.city ?? "",
      country: value?.country ?? "",
      ...value,
      ...patch,
    });
  return (
    <fieldset className="grid gap-3 rounded-xl border p-4">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <Input
        placeholder="Address line 1"
        value={value?.line1 ?? ""}
        onChange={(event) => update({ line1: event.target.value })}
      />
      <Input
        placeholder="Address line 2"
        value={value?.line2 ?? ""}
        onChange={(event) => update({ line2: event.target.value })}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          placeholder="City"
          value={value?.city ?? ""}
          onChange={(event) => update({ city: event.target.value })}
        />
        <Input
          placeholder="Region"
          value={value?.region ?? ""}
          onChange={(event) => update({ region: event.target.value })}
        />
        <Input
          placeholder="Postal code"
          value={value?.postalCode ?? ""}
          onChange={(event) => update({ postalCode: event.target.value })}
        />
      </div>
      <Input
        placeholder="Country"
        value={value?.country ?? ""}
        onChange={(event) => update({ country: event.target.value })}
      />
    </fieldset>
  );
}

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

export function FieldGroup({
  title,
  children,
}: {
  readonly title?: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <section className="grid gap-4">
      {title !== undefined && (
        <h3 className="text-sm font-semibold">{title}</h3>
      )}
      {children}
    </section>
  );
}

export function Fieldset({
  legend,
  children,
}: {
  readonly legend: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <fieldset className="grid gap-3 rounded-xl border p-4">
      <legend className="px-1 text-sm font-medium">{legend}</legend>
      {children}
    </fieldset>
  );
}
