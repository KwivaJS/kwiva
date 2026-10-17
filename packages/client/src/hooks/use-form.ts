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

import { callRoute } from "../client";
import type { ClientErrorShape } from "../client-config";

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

function isClientErrorShape(value: unknown): value is ClientErrorShape {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { code?: unknown }).code === "string" &&
    typeof (value as { message?: unknown }).message === "string" &&
    typeof (value as { status?: unknown }).status === "number"
  );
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
  const transformRef = useRef<((data: TData) => unknown) | undefined>(
    options.transform
  );
  const [data, setDataState] = useState<TData>(initial);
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
      setProcessing(true);
      setErrorsState({});
      try {
        const body = transformRef.current?.(data) ?? data;
        return await callRoute(routeId, { ...args, body });
      } catch (error: unknown) {
        if (isClientErrorShape(error) && error.fields !== undefined) {
          const mapped: FormErrors = {};
          for (const [field, messages] of Object.entries(error.fields)) {
            mapped[field] = Array.isArray(messages)
              ? messages.map(String)
              : [String(messages)];
          }
          setErrorsState(mapped);
          return undefined;
        }
        throw error;
      } finally {
        setProcessing(false);
      }
    },
    [data]
  );

  const post = useCallback(
    (routeId: string, args?: Record<string, unknown>) => submit(routeId, args),
    [submit]
  );
  const patch = useCallback(
    (routeId: string, args?: Record<string, unknown>) => submit(routeId, args),
    [submit]
  );
  const put = useCallback(
    (routeId: string, args?: Record<string, unknown>) => submit(routeId, args),
    [submit]
  );
  const remove = useCallback(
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
    post,
    patch,
    put,
    delete: remove,
  };
}
