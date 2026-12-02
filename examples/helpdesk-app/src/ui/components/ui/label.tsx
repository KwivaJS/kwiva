// Vendored shadcn-style Label — native <label>, no Radix.
import * as React from "react";

import { cn } from "../../lib/utils";

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn("grid gap-1 text-sm font-medium", className)}
    {...props}
  />
));
Label.displayName = "Label";
