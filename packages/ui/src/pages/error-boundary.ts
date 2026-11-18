// Error boundary — catches render errors after hydration (R2b Wave 3).

import {
  Component,
  createElement,
  type ErrorInfo,
  type ReactNode,
} from "react";

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
  /** Static fallback or renderer receiving the error + reset callback. */
  readonly fallback?:
    ReactNode | ((error: unknown, reset: () => void) => ReactNode);
  readonly onError?: (error: unknown, info: ErrorInfo) => void;
}

interface ErrorBoundaryState {
  readonly error: unknown;
}

/** Renders `fallback` (or a minimal message) when a child throws. */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { error: undefined };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    this.props.onError?.(error, info);
  }

  reset = (): void => {
    this.setState({ error: undefined });
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (error === undefined) return this.props.children;
    const { fallback } = this.props;
    if (typeof fallback === "function") return fallback(error, this.reset);
    if (fallback !== undefined) return fallback;
    const message = error instanceof Error ? error.message : String(error);
    return createElement(
      "div",
      { role: "alert" },
      createElement("h1", null, "Something went wrong"),
      createElement("p", null, message),
      createElement("button", { type: "button", onClick: this.reset }, "Retry")
    );
  }
}
