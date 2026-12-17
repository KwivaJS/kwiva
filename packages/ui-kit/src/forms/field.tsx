// Field wrapper: label, description, error, required marker.

import type { ReactNode } from "react";

import { Label } from "../primitives/shadcn/label";
import { cn } from "../utils";

export interface FieldProps {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly error?: readonly string[];
  readonly required?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
  readonly orientation?: "vertical" | "horizontal";
}

export function Field({
  id,
  label,
  description,
  error,
  required,
  children,
  className,
  orientation = "vertical",
}: FieldProps): ReactNode {
  return (
    <div
      className={cn(
        "grid gap-2",
        orientation === "horizontal" &&
          "sm:grid-cols-[12rem_1fr] sm:items-start",
        className
      )}
    >
      <div className="grid gap-1">
        <Label htmlFor={id}>
          {label}
          {required === true && <span className="text-destructive">*</span>}
        </Label>
        {description !== undefined && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      <div className="grid gap-1.5">
        {children}
        {error !== undefined && error.length > 0 && (
          <p role="alert" className="text-xs text-destructive">
            {error[0]}
          </p>
        )}
      </div>
    </div>
  );
}
