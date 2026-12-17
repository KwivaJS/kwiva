// Generated create/edit forms: one control per model column, typed by the
// model IR kind and submitted through `@kwivajs/client` mutations.

import { useState, type FormEvent, type ReactNode } from "react";

import { useMutation, useResource } from "@kwivajs/client";
import { usePage, useRouter } from "@kwivajs/ui";
import {
  Button,
  CheckboxField,
  DateField,
  DateTimeField,
  FormActions,
  FormGrid,
  FormSection,
  JsonField,
  NumberField,
  SelectField,
  Skeleton,
  TextField,
  TextareaField,
  TimeField,
  UnsavedGuard,
} from "@kwivajs/ui-kit";

import { PanelPageHeader } from "../rendering";
import {
  bodyOf,
  coerceFieldValue,
  formFieldsOf,
  humanize,
  initialValueOf,
  messageOf,
  type FormField,
} from "./resource-form-fields";

export { coerceFieldValue, formFieldsOf, initialValueOf };
export type { FormField };

function ScalarControl({
  field,
  label,
  text,
  onChange,
}: {
  readonly field: FormField;
  readonly label: string;
  readonly text: string;
  readonly onChange: (value: string) => void;
}): ReactNode {
  switch (field.kind) {
    case "text":
      return (
        <TextareaField
          label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case "enum":
      return (
        <SelectField
          label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        >
          {(field.enumValues ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </SelectField>
      );
    case "date":
      return (
        <DateField
          label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case "time":
      return (
        <TimeField
          label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case "dateTime":
      return (
        <DateTimeField
          label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case "integer":
    case "bigint":
    case "float":
      return (
        <NumberField
          label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    default:
      return (
        <TextField
          label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
  }
}

function FieldControl({
  field,
  value,
  onChange,
}: {
  readonly field: FormField;
  readonly value: unknown;
  readonly onChange: (name: string, value: unknown) => void;
}): ReactNode {
  const label = humanize(field.name);
  if (field.kind === "boolean") {
    return (
      <CheckboxField
        label={label}
        checked={value === true}
        onChange={(event) => onChange(field.name, event.target.checked)}
      />
    );
  }
  const text = typeof value === "string" ? value : "";
  if (field.kind === "json") {
    return (
      <JsonField
        label={label}
        value={text}
        onChange={(next) => onChange(field.name, next)}
      />
    );
  }
  return (
    <ScalarControl
      field={field}
      label={label}
      text={text}
      onChange={(next) => onChange(field.name, next)}
    />
  );
}

function useFormState(
  fields: readonly FormField[],
  initial: Record<string, unknown>
) {
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(
      fields.map((field) => [
        field.name,
        initialValueOf(field, initial[field.name]),
      ])
    )
  );
  const [dirty, setDirty] = useState(false);
  const set = (name: string, value: unknown) => {
    setDirty(true);
    setValues((current) => ({ ...current, [name]: value }));
  };
  return { values, set, dirty, reset: () => setDirty(false) };
}

function FormError({ message }: { readonly message?: string }): ReactNode {
  if (message === undefined) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

export interface ResourceFormProps {
  readonly mode: "create" | "edit";
  readonly label: string;
  readonly descriptor: Record<string, unknown>;
  readonly initial?: Record<string, unknown>;
  readonly recordId?: string;
}

export function ResourceForm({
  mode,
  label,
  descriptor,
  initial = {},
  recordId,
}: ResourceFormProps): ReactNode {
  const model = String(descriptor["model"] ?? "");
  const rawFields = Array.isArray(descriptor["fieldDetails"])
    ? (descriptor["fieldDetails"] as FormField[])
    : [];
  const fields = formFieldsOf(
    rawFields,
    typeof descriptor["tenantField"] === "string"
      ? descriptor["tenantField"]
      : undefined
  );
  const { values, set, dirty, reset } = useFormState(fields, initial);
  const [error, setError] = useState<string | undefined>();
  const router = useRouter();
  const back = String(descriptor["listPath"] ?? "/");
  const mutation = useMutation<unknown, Record<string, unknown>>(
    model === "" ? "" : `${model}.${mode === "create" ? "create" : "update"}`
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(undefined);
    try {
      await mutation.mutateAsync({
        body: bodyOf(fields, values),
        ...(mode === "edit" && recordId !== undefined
          ? { params: { id: recordId } }
          : {}),
      });
      reset();
      await router.visit(back);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  return (
    <form className="flex max-w-3xl flex-col gap-4" onSubmit={submit}>
      <PanelPageHeader
        title={label}
        description={
          mode === "create" ? "Create a record." : "Update this record."
        }
      />
      <FormError message={error} />
      <FormSection>
        <FormGrid columns={2}>
          {fields.map((field) => (
            <FieldControl
              key={field.name}
              field={field}
              value={values[field.name]}
              onChange={set}
            />
          ))}
        </FormGrid>
      </FormSection>
      <UnsavedGuard dirty={dirty} />
      <FormActions>
        <Button
          type="button"
          variant="outline"
          onClick={() => void router.visit(back)}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save"}
        </Button>
      </FormActions>
    </form>
  );
}

export function ResourceCreatePage({
  label,
  descriptor,
}: {
  readonly label: string;
  readonly descriptor: Record<string, unknown>;
}): ReactNode {
  return <ResourceForm mode="create" label={label} descriptor={descriptor} />;
}

export function ResourceEditPage({
  label,
  descriptor,
}: {
  readonly label: string;
  readonly descriptor: Record<string, unknown>;
}): ReactNode {
  const page = usePage();
  const id = page.params?.["id"] ?? "";
  const model = String(descriptor["model"] ?? "");
  const result = useResource(
    model === "" ? "" : `${model}.get`,
    { params: { id } },
    { enabled: model !== "" && id !== "" }
  );
  if (result.isPending) return <Skeleton className="h-64 w-full" />;
  if (result.error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Could not load record.
      </p>
    );
  }
  return (
    <ResourceForm
      mode="edit"
      label={label}
      descriptor={descriptor}
      recordId={id}
      initial={(result.data ?? {}) as Record<string, unknown>}
    />
  );
}
