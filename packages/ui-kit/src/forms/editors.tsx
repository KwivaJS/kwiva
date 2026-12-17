// Editor and upload fields. V1 uses textareas and native file inputs; a
// sealed code-editor engine is a V1.x decision.

import { useState, type ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import { Input } from "../primitives/shadcn/input";
import { Textarea } from "../primitives/shadcn/textarea";
import { cn } from "../utils";
import { Field } from "./field";

export function JsonField({
  label,
  value = "",
  onChange,
  id = "field-json",
}: {
  readonly label: string;
  readonly value?: string;
  readonly onChange?: (value: string) => void;
  readonly id?: string;
}): ReactNode {
  let error: string | undefined;
  if (value.trim() !== "") {
    try {
      JSON.parse(value);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Invalid JSON";
    }
  }
  return (
    <Field
      id={id}
      label={label}
      {...(error !== undefined ? { error: [error] } : {})}
    >
      <Textarea
        id={id}
        className="font-mono text-xs"
        rows={8}
        value={value}
        aria-invalid={error !== undefined}
        onChange={(event) => onChange?.(event.target.value)}
      />
    </Field>
  );
}

export function CodeField({
  label,
  language = "ts",
  value = "",
  onChange,
  id = "field-code",
}: {
  readonly label: string;
  readonly language?: string;
  readonly value?: string;
  readonly onChange?: (value: string) => void;
  readonly id?: string;
}): ReactNode {
  return (
    <Field id={id} label={label} description={language}>
      <Textarea
        id={id}
        className="min-h-48 font-mono text-xs"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
      />
    </Field>
  );
}

export function MarkdownField({
  label,
  value = "",
  onChange,
  id = "field-markdown",
}: {
  readonly label: string;
  readonly value?: string;
  readonly onChange?: (value: string) => void;
  readonly id?: string;
}): ReactNode {
  const [preview, setPreview] = useState(false);
  return (
    <Field id={id} label={label}>
      <div className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setPreview((value) => !value)}
        >
          {preview ? "Write" : "Preview"}
        </Button>
      </div>
      {preview ? (
        <pre className="min-h-32 rounded-lg border bg-muted/30 p-3 text-sm whitespace-pre-wrap">
          {value}
        </pre>
      ) : (
        <Textarea
          id={id}
          className="min-h-32"
          value={value}
          onChange={(event) => onChange?.(event.target.value)}
        />
      )}
    </Field>
  );
}

export function FileField({
  label,
  accept,
  onChange,
  id = "field-file",
}: {
  readonly label: string;
  readonly accept?: string;
  readonly onChange?: (file: File | undefined) => void;
  readonly id?: string;
}): ReactNode {
  return (
    <Field id={id} label={label}>
      <Input
        id={id}
        type="file"
        accept={accept}
        onChange={(event) => onChange?.(event.target.files?.[0])}
      />
    </Field>
  );
}

export function ImageField({
  label,
  accept = "image/*",
  onChange,
  id = "field-image",
}: {
  readonly label: string;
  readonly accept?: string;
  readonly onChange?: (file: File | undefined) => void;
  readonly id?: string;
}): ReactNode {
  const [preview, setPreview] = useState<string | undefined>(undefined);
  return (
    <Field id={id} label={label}>
      {preview !== undefined && (
        <img
          src={preview}
          alt="Selected preview"
          className="max-h-40 rounded-lg border object-contain"
        />
      )}
      <Input
        id={id}
        type="file"
        accept={accept}
        onChange={(event) => {
          const file = event.target.files?.[0];
          onChange?.(file);
          setPreview(
            file === undefined ? undefined : URL.createObjectURL(file)
          );
        }}
      />
    </Field>
  );
}

export function DropzoneField({
  label,
  accept,
  onFiles,
  maxMb = 20,
}: {
  readonly label: string;
  readonly accept?: string;
  readonly onFiles?: (files: File[]) => void;
  readonly maxMb?: number;
}): ReactNode {
  const [over, setOver] = useState(false);
  const [names, setNames] = useState<string[]>([]);
  const [error, setError] = useState<string | undefined>(undefined);
  const take = (files: FileList | null) => {
    if (files === null) return;
    const list = [...files];
    const tooLarge = list.find((file) => file.size > maxMb * 1024 * 1024);
    if (tooLarge !== undefined) {
      setError(`${tooLarge.name} exceeds ${maxMb} MB`);
      return;
    }
    setError(undefined);
    setNames(list.map((file) => file.name));
    onFiles?.(list);
  };
  return (
    <Field
      id="field-dropzone"
      label={label}
      {...(error !== undefined ? { error: [error] } : {})}
    >
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          take(event.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground",
          over && "border-primary bg-primary/5"
        )}
      >
        <Icon name="download" size={20} />
        <p className="mt-2">Drop files here or</p>
        <label className="mt-1 cursor-pointer font-medium text-foreground underline underline-offset-2">
          browse
          <input
            type="file"
            multiple
            accept={accept}
            className="sr-only"
            onChange={(event) => take(event.target.files)}
          />
        </label>
        <p className="mt-1 text-xs">Max {maxMb} MB per file</p>
        {names.length > 0 && (
          <p className="mt-2 text-xs text-foreground">{names.join(", ")}</p>
        )}
      </div>
    </Field>
  );
}
