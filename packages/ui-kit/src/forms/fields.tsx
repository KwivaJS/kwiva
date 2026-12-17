// Core field components. Every kind accepts a common disabled/invalid state.

import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

import { Checkbox } from "../primitives/shadcn/checkbox";
import { Input } from "../primitives/shadcn/input";
import { Label } from "../primitives/shadcn/label";
import { Textarea } from "../primitives/shadcn/textarea";
import { cn } from "../utils";
import { Field } from "./field";

export function TextField({
  label,
  error,
  description,
  id,
  ...props
}: {
  readonly label: string;
  readonly error?: readonly string[];
  readonly description?: string;
} & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  const fieldId = id ?? "field-text";
  return (
    <Field
      id={fieldId}
      label={label}
      {...(error !== undefined ? { error } : {})}
      {...(description !== undefined ? { description } : {})}
    >
      <Input id={fieldId} aria-invalid={error !== undefined} {...props} />
    </Field>
  );
}

export function NumberField({
  label,
  error,
  id,
  ...props
}: {
  readonly label: string;
  readonly error?: readonly string[];
} & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  const fieldId = id ?? "field-number";
  return (
    <Field
      id={fieldId}
      label={label}
      {...(error !== undefined ? { error } : {})}
    >
      <Input
        id={fieldId}
        type="number"
        inputMode="decimal"
        aria-invalid={error !== undefined}
        {...props}
      />
    </Field>
  );
}

export function DateField({
  label,
  error,
  id,
  ...props
}: {
  readonly label: string;
  readonly error?: readonly string[];
} & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  const fieldId = id ?? "field-date";
  return (
    <Field
      id={fieldId}
      label={label}
      {...(error !== undefined ? { error } : {})}
    >
      <Input
        id={fieldId}
        type="date"
        aria-invalid={error !== undefined}
        {...props}
      />
    </Field>
  );
}

export function DateTimeField({
  label,
  error,
  id,
  ...props
}: {
  readonly label: string;
  readonly error?: readonly string[];
} & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  const fieldId = id ?? "field-datetime";
  return (
    <Field
      id={fieldId}
      label={label}
      {...(error !== undefined ? { error } : {})}
    >
      <Input
        id={fieldId}
        type="datetime-local"
        aria-invalid={error !== undefined}
        {...props}
      />
    </Field>
  );
}

export function TimeField({
  label,
  error,
  id,
  ...props
}: {
  readonly label: string;
  readonly error?: readonly string[];
} & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  const fieldId = id ?? "field-time";
  return (
    <Field
      id={fieldId}
      label={label}
      {...(error !== undefined ? { error } : {})}
    >
      <Input
        id={fieldId}
        type="time"
        aria-invalid={error !== undefined}
        {...props}
      />
    </Field>
  );
}

export function TextareaField({
  label,
  error,
  id,
  ...props
}: {
  readonly label: string;
  readonly error?: readonly string[];
} & TextareaHTMLAttributes<HTMLTextAreaElement>): ReactNode {
  const fieldId = id ?? "field-textarea";
  return (
    <Field
      id={fieldId}
      label={label}
      {...(error !== undefined ? { error } : {})}
    >
      <Textarea id={fieldId} aria-invalid={error !== undefined} {...props} />
    </Field>
  );
}

export function SelectField({
  label,
  error,
  id,
  children,
  ...props
}: {
  readonly label: string;
  readonly error?: readonly string[];
  readonly children: ReactNode;
} & SelectHTMLAttributes<HTMLSelectElement>): ReactNode {
  const fieldId = id ?? "field-select";
  return (
    <Field
      id={fieldId}
      label={label}
      {...(error !== undefined ? { error } : {})}
    >
      <select
        id={fieldId}
        className={cn(
          "flex h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none",
          "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        )}
        aria-invalid={error !== undefined}
        {...props}
      >
        {children}
      </select>
    </Field>
  );
}

export function CheckboxField({
  label,
  id,
  ...props
}: {
  readonly label: string;
} & InputHTMLAttributes<HTMLInputElement>): ReactNode {
  const fieldId = id ?? "field-checkbox";
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={fieldId} />
      <Label htmlFor={fieldId} className="font-normal">
        {label}
      </Label>
    </div>
  );
}
