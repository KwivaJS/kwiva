// Additional scalar fields from the ui-kit inventory.

import { useState, type InputHTMLAttributes, type ReactNode } from "react";

import { Icon } from "../icons";
import { Input } from "../primitives/shadcn/input";
import { Label } from "../primitives/shadcn/label";
import { cn } from "../utils";
import { Field } from "./field";

type Common = {
  readonly label: string;
  readonly error?: readonly string[];
  readonly description?: string;
  readonly id?: string;
};

function withField(
  id: string,
  label: string,
  error: readonly string[] | undefined,
  description: string | undefined,
  control: ReactNode
): ReactNode {
  return (
    <Field
      id={id}
      label={label}
      {...(error !== undefined ? { error } : {})}
      {...(description !== undefined ? { description } : {})}
    >
      {control}
    </Field>
  );
}

export function EmailField({
  label,
  error,
  description,
  id = "field-email",
  ...props
}: Common & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  return withField(
    id,
    label,
    error,
    description,
    <Input
      id={id}
      type="email"
      autoComplete="email"
      aria-invalid={error !== undefined}
      {...props}
    />
  );
}

export function URLField({
  label,
  error,
  description,
  id = "field-url",
  ...props
}: Common & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  return withField(
    id,
    label,
    error,
    description,
    <Input
      id={id}
      type="url"
      inputMode="url"
      aria-invalid={error !== undefined}
      {...props}
    />
  );
}

export function PasswordField({
  label,
  error,
  description,
  id = "field-password",
  ...props
}: Common & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  const [show, setShow] = useState(false);
  return withField(
    id,
    label,
    error,
    description,
    <div className="relative">
      <Input
        id={id}
        type={show ? "text" : "password"}
        className="pr-10"
        aria-invalid={error !== undefined}
        {...props}
      />
      <button
        type="button"
        onClick={() => setShow((value) => !value)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
      >
        <Icon name={show ? "eye" : "shield"} />
      </button>
    </div>
  );
}

export function SearchField({
  label,
  error,
  description,
  id = "field-search",
  ...props
}: Common & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  return withField(
    id,
    label,
    error,
    description,
    <div className="relative">
      <Icon
        name="search"
        className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        id={id}
        type="search"
        className="pl-8"
        aria-invalid={error !== undefined}
        {...props}
      />
    </div>
  );
}

export function ColorField({
  label,
  error,
  description,
  id = "field-color",
  ...props
}: Common & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  return withField(
    id,
    label,
    error,
    description,
    <div className="flex items-center gap-2">
      <Input id={id} type="color" className="h-8 w-12 p-1" {...props} />
      <Input aria-label={`${label} hex`} className="flex-1" {...props} />
    </div>
  );
}

export function SliderField({
  label,
  error,
  description,
  id = "field-slider",
  ...props
}: Common & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  return withField(
    id,
    label,
    error,
    description,
    <Input id={id} type="range" className="border-0 p-0" {...props} />
  );
}

export function RatingField({
  label,
  error,
  description,
  max = 5,
  id = "field-rating",
  value = 0,
  onChange,
}: Common & {
  readonly max?: number;
  readonly value?: number;
  readonly onChange?: (value: number) => void;
}): ReactNode {
  return withField(
    id,
    label,
    error,
    description,
    <div
      className="flex items-center gap-1"
      role="radiogroup"
      aria-label={label}
    >
      {Array.from({ length: max }).map((_item, index) => (
        <button
          key={index}
          type="button"
          role="radio"
          aria-checked={index < value}
          aria-label={`${index + 1} of ${max}`}
          onClick={() => onChange?.(index + 1)}
          className={cn(
            "text-muted-foreground transition-colors hover:text-amber-500",
            index < value && "text-amber-500"
          )}
        >
          <Icon name="sparkle" weight={index < value ? "fill" : "regular"} />
        </button>
      ))}
    </div>
  );
}

export function TagsField({
  label,
  error,
  description,
  id = "field-tags",
  value = [],
  onChange,
}: Common & {
  readonly value?: readonly string[];
  readonly onChange?: (tags: string[]) => void;
}): ReactNode {
  const [draft, setDraft] = useState("");
  const add = () => {
    const tag = draft.trim();
    if (tag === "" || value.includes(tag)) return;
    onChange?.([...value, tag]);
    setDraft("");
  };
  return withField(
    id,
    label,
    error,
    description,
    <div className="grid gap-2">
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          onClick={add}
          className="rounded-lg border px-2 text-sm hover:bg-muted"
        >
          Add
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs"
          >
            {tag}
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={() => onChange?.(value.filter((item) => item !== tag))}
            >
              <Icon name="x" size={10} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

export function TimezoneField({
  label,
  id = "field-timezone",
  options,
}: {
  readonly label: string;
  readonly id?: string;
  readonly options?: readonly string[];
}): ReactNode {
  const zones = options ?? [
    "UTC",
    "America/New_York",
    "Europe/London",
    "Asia/Tokyo",
  ];
  return (
    <Field id={id} label={label}>
      <select
        id={id}
        className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
      >
        {zones.map((zone) => (
          <option key={zone} value={zone}>
            {zone}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function LabeledGroup({
  label,
  children,
  description,
}: {
  readonly label: string;
  readonly children: ReactNode;
  readonly description?: string;
}): ReactNode {
  return (
    <div className="grid gap-2">
      <Label>{label}</Label>
      {description !== undefined && (
        <p className="text-xs text-muted-foreground">{description}</p>
      )}
      {children}
    </div>
  );
}
