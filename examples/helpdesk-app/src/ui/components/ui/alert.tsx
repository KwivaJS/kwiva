// Vendored shadcn-style Alert — native elements, lucide-react icon, no Radix.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, Info } from "lucide-react";

import { cn } from "../../lib/utils";

const alertVariants = cva(
  "relative flex gap-3 rounded-card border p-4 text-sm [&>svg]:mt-0.5 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-line bg-surface text-ink [&>svg]:text-accent",
        info: "border-accent/30 bg-accent-soft text-ink [&>svg]:text-accent",
        destructive:
          "border-danger/30 bg-danger/5 text-danger [&>svg]:text-danger",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface AlertProps
  extends
    React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {}

export function Alert({
  className,
  variant = "default",
  children,
  ...props
}: AlertProps) {
  const Icon = variant === "destructive" ? AlertCircle : Info;
  return (
    <div
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <Icon aria-hidden="true" />
      <div className="space-y-1">{children}</div>
    </div>
  );
}

export const AlertTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h5
    ref={ref}
    className={cn("font-medium leading-none", className)}
    {...props}
  />
));
AlertTitle.displayName = "AlertTitle";

export const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p ref={ref} className={cn("text-sm text-muted", className)} {...props} />
));
AlertDescription.displayName = "AlertDescription";
