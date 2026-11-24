// useUpload — multipart writes through the typed client (M4, R2b Wave 3).
//
// `mutate({ file })` builds `FormData` and hands it to the route body.
// Extra scalar fields can ride in `fields` (e.g. `{ title }`). Progress is not
// reported: fetch has no upload progress; a route-level XHR adapter is an
// R3 concern.

import {
  useMutation,
  type MutationHookOptions,
  type KwivaMutationResult,
} from "./use-mutation";

export interface UploadVariables {
  /** Single file (default field `file`). */
  readonly file?: File | Blob;
  /** Multiple files (field `files`). */
  readonly files?: ReadonlyArray<File | Blob>;
  /** Override the single-file field name (default `file`). */
  readonly field?: string;
  /** Override the multi-file field name (default `files`). */
  readonly filesField?: string;
  /** Additional scalar fields. */
  readonly fields?: Readonly<Record<string, string | number | boolean>>;
}

function toFormData(variables: UploadVariables): FormData {
  const form = new FormData();
  if (variables.file !== undefined) {
    form.append(variables.field ?? "file", variables.file);
  }
  for (const file of variables.files ?? []) {
    form.append(variables.filesField ?? "files", file);
  }
  for (const [key, value] of Object.entries(variables.fields ?? {})) {
    form.append(key, String(value));
  }
  return form;
}

/** Upload mutation for one route (`multipart/form-data`). */
export function useUpload<TData = unknown>(
  routeId: string,
  options: MutationHookOptions<TData, UploadVariables> = {}
): KwivaMutationResult<TData, UploadVariables> {
  return useMutation<TData, UploadVariables>(routeId, {
    ...options,
    mapVariables: (variables) => ({ body: toFormData(variables) }),
  });
}
