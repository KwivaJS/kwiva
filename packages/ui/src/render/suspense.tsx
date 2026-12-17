// Streaming boundaries for pages: Suspense and ErrorBoundary in one place.
//
// React's Fizz server renderer handles a thrown render error at the nearest
// Suspense boundary (it emits that fallback and retries the segment in the
// browser), while an ErrorBoundary takes over during the client retry. Pages
// that stream therefore want the boundary OUTSIDE the error boundary;
// `StreamBoundary` encodes that order.

import { Suspense as ReactSuspense, type ReactNode } from "react";

import {
  ErrorBoundary,
  type ErrorBoundaryProps,
} from "../pages/error-boundary";

export { ErrorBoundary };
export type { ErrorBoundaryProps };

/** React's `Suspense`, re-exported so pages import every boundary from here. */
export const Suspense = ReactSuspense;

export interface StreamBoundaryProps {
  readonly children: ReactNode;
  /** Streamed while the subtree has not resolved (server and client). */
  readonly fallback?: ReactNode;
  /** Rendered by the error boundary after a client render error. */
  readonly errorFallback?: ErrorBoundaryProps["fallback"];
  /** Observes errors caught by the error boundary. */
  readonly onError?: ErrorBoundaryProps["onError"];
}

/**
 * `Suspense` wrapping an `ErrorBoundary`. The Suspense boundary keeps a
 * server render error from aborting the document; the ErrorBoundary renders
 * the error fallback once the errored segment is retried in the browser.
 */
export function StreamBoundary(props: StreamBoundaryProps): ReactNode {
  return (
    <ReactSuspense fallback={props.fallback ?? null}>
      <ErrorBoundary fallback={props.errorFallback} onError={props.onError}>
        {props.children}
      </ErrorBoundary>
    </ReactSuspense>
  );
}
