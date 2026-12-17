// Lightweight toast region. CSS transitions only; no engine.

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { Icon } from "../icons";
import { cn } from "../utils";

export interface ToastMessage {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly variant?: "default" | "success" | "danger";
}

interface ToastState {
  readonly toasts: readonly ToastMessage[];
  push(toast: Omit<ToastMessage, "id">): void;
  dismiss(id: string): void;
}

const ToastContext = createContext<ToastState | undefined>(undefined);

export function ToastProvider({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const [toasts, setToasts] = useState<readonly ToastMessage[]>([]);
  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);
  const push = useCallback(
    (toast: Omit<ToastMessage, "id">) => {
      const id = crypto.randomUUID();
      setToasts((current) => [...current, { ...toast, id }]);
      setTimeout(() => dismiss(id), 4000);
    },
    [dismiss]
  );
  const value = useMemo(
    () => ({ toasts, push, dismiss }),
    [toasts, push, dismiss]
  );
  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastRegion />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastState {
  const value = useContext(ToastContext);
  if (value === undefined)
    throw new Error("useToast must be used within ToastProvider");
  return value;
}

/** Presentational toast card (also used by the parity gallery). */
export function ToastItem({
  toast,
  onDismiss,
}: {
  readonly toast: ToastMessage;
  readonly onDismiss?: (id: string) => void;
}): ReactNode {
  return (
    <div
      className={cn(
        "pointer-events-auto flex items-start gap-2 rounded-xl border bg-popover p-3 text-sm text-popover-foreground shadow-lg",
        toast.variant === "success" && "border-success/30",
        toast.variant === "danger" && "border-destructive/30"
      )}
    >
      <Icon
        name={
          toast.variant === "danger"
            ? "warning"
            : toast.variant === "success"
              ? "check-circle"
              : "sparkle"
        }
        className={cn(
          "mt-0.5 shrink-0",
          toast.variant === "danger" && "text-destructive",
          toast.variant === "success" && "text-success"
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{toast.title}</p>
        {toast.description !== undefined && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            {toast.description}
          </p>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        className="text-muted-foreground hover:text-foreground"
        onClick={() => onDismiss?.(toast.id)}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}

export function ToastRegion(): ReactNode {
  const value = useContext(ToastContext);
  if (value === undefined) return null;
  return (
    <div
      data-slot="toast-region"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-full max-w-xs flex-col gap-2"
    >
      {value.toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={value.dismiss} />
      ))}
    </div>
  );
}
