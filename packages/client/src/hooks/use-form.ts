// useForm — Inertia-style form helper (M4, batch 4.4).
//
// `useForm({ title: "" }, "PostsController.create")` binds form state to a
// mutation route: `data`, per-field `errors` (mapped from the framework
// `fields` shape), `processing`, `submit` (+ `post`/`patch`/`put`/`delete`
// shortcuts), `transform`, `reset`, `clearErrors`, `setError`, `setData`.
// Validation-shaped failures (422 or a `fields` body) populate `errors` and
// resolve `undefined`; anything else throws. `progress` stays null — fetch
// has no upload progress (documented limitation; XHR uploads are future).

import { useCallback, useRef, useState } from "react";

import { callRoute, toClientError } from "../client";
import { ClientRequestError } from "../route-codec";
import { invalidate, routeFamily } from "./use-mutation";

/** Field errors (`field → messages`). */
export type FormErrors = Record<string, string[]>;

export interface UseFormOptions<TData> {
  /** Map form data to the request body before submit. */
  transform?: (data: TData) => unknown;
}

export interface UseFormResult<TData> {
  data: TData;
  setData: ((patch: Partial<TData>) => void) &
    (<K extends keyof TData>(key: K, value: TData[K]) => void);
  errors: FormErrors;
  setError: (field: string, messages: string | string[]) => void;
  clearErrors: (...fields: Array<keyof TData | string>) => void;
  processing: boolean;
  /** Always null (fetch has no upload progress). */
  progress: null;
  transform: (fn: (data: TData) => unknown) => void;
  reset: (...keys: Array<keyof TData>) => void;
  /**
   * Submit to a route (the route's method wins — `post`/`patch`/`put`/
   * `delete` are familiar aliases for the same call).
   */
  submit: (routeId: string, args?: Record<string, unknown>) => Promise<unknown>;
  post: (routeId: string, args?: Record<string, unknown>) => Promise<unknown>;
  patch: (routeId: string, args?: Record<string, unknown>) => Promise<unknown>;
  put: (routeId: string, args?: Record<string, unknown>) => Promise<unknown>;
  delete: (routeId: string, args?: Record<string, unknown>) => Promise<unknown>;
}

function mapFormFields(fields: Record<string, unknown>): FormErrors {
  const mapped: FormErrors = {};
  for (const [field, messages] of Object.entries(fields)) {
    mapped[field] = Array.isArray(messages)
      ? messages.map(String)
      : [String(messages)];
  }
  return mapped;
}

/**
 * Field errors from a thrown failure. An already-normalized client error is
 * read as-is (never normalized twice); anything else is normalized once.
 * Returns `undefined` when the failure is not validation-shaped.
 */
export function formErrorsFrom(error: unknown): FormErrors | undefined {
  const shape =
    error instanceof ClientRequestError ? error : toClientError(0, error);
  return shape.fields === undefined ? undefined : mapFormFields(shape.fields);
}

async function submitForm(
  routeId: string,
  args: Record<string, unknown>,
  body: unknown,
  setProcessing: (value: boolean) => void,
  setErrors: (value: FormErrors) => void
): Promise<unknown> {
  setProcessing(true);
  setErrors({});
  try {
    const result = await callRoute(routeId, { ...args, body });
    // Writes share the mutation path: a successful submit refreshes every
    // read under the route's controller family (validation errors do not).
    await invalidate(routeFamily(routeId));
    return result;
  } catch (error: unknown) {
    const mapped = formErrorsFrom(error);
    if (mapped !== undefined) {
      setErrors(mapped);
      return undefined;
    }
    throw error;
  } finally {
    setProcessing(false);
  }
}

/**
 * Bind form state: `const form = useForm({ title: "" })`, render
 * `form.data.title`, submit with `form.post("PostsController.create")`.
 */
export function useForm<TData extends Record<string, unknown>>(
  initial: TData,
  options: UseFormOptions<TData> = {}
): UseFormResult<TData> {
  const initialRef = useRef(initial);
  const transformRef = useRef(options.transform);
  const [transformVersion, setTransformVersion] = useState(0);
  const [data, setDataState] = useState<TData>(initial);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [errors, setErrorsState] = useState<FormErrors>({});
  const [processing, setProcessing] = useState<boolean>(false);

  const setData = useCallback(
    ((keyOrPatch: keyof TData | Partial<TData>, value?: unknown) => {
      if (typeof keyOrPatch === "object" && keyOrPatch !== null) {
        setDataState((prev) => ({ ...prev, ...keyOrPatch }));
      } else {
        const key = keyOrPatch as keyof TData;
        setDataState((prev) => ({ ...prev, [key]: value }));
      }
    }) as UseFormResult<TData>["setData"],
    []
  );

  const setError = useCallback((field: string, messages: string | string[]) => {
    setErrorsState((prev) => ({
      ...prev,
      [field]: Array.isArray(messages) ? messages : [messages],
    }));
  }, []);

  const clearErrors = useCallback((...fields: Array<keyof TData | string>) => {
    setErrorsState((prev) => {
      if (fields.length === 0) return {};
      const next = { ...prev };
      for (const field of fields) delete next[String(field)];
      return next;
    });
  }, []);

  const transform = useCallback((fn: (formData: TData) => unknown): void => {
    transformRef.current = fn;
    setTransformVersion((version) => version + 1);
  }, []);

  const reset = useCallback((...keys: Array<keyof TData>) => {
    if (keys.length === 0) {
      setDataState({ ...initialRef.current });
    } else {
      setDataState((prev) => {
        const next = { ...prev };
        for (const key of keys) next[key] = initialRef.current[key];
        return next;
      });
    }
    setErrorsState({});
  }, []);

  const submit = useCallback(
    async (
      routeId: string,
      args: Record<string, unknown> = {}
    ): Promise<unknown> => {
      const current = dataRef.current;
      const body = transformRef.current?.(current) ?? current;
      return submitForm(routeId, args, body, setProcessing, (errors) =>
        setErrorsState(errors)
      );
    },
    [transformVersion]
  );

  const alias = useCallback(
    (routeId: string, args?: Record<string, unknown>) => submit(routeId, args),
    [submit]
  );

  return {
    data,
    setData,
    errors,
    setError,
    clearErrors,
    processing,
    progress: null,
    transform,
    reset,
    submit,
    post: alias,
    patch: alias,
    put: alias,
    delete: alias,
  };
}
