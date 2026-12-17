// Reference toggle and toggle group over Base UI.

import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../utils";
import { BaseToggle, BaseToggleGroup } from "../base-ui";

export const toggleVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-[color,box-shadow] outline-none hover:bg-muted hover:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-pressed:bg-accent data-pressed:text-accent-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border border-input bg-transparent shadow-xs",
      },
      size: {
        default: "h-8 min-w-8 px-2.5",
        sm: "h-7 min-w-7 px-2",
        lg: "h-9 min-w-9 px-2.5",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);

export function Toggle({
  className,
  variant,
  size,
  ...props
}: BaseToggle.Props & VariantProps<typeof toggleVariants>): React.ReactNode {
  return (
    <BaseToggle
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export function ToggleGroup({
  className,
  children,
  ...props
}: BaseToggleGroup.Props): React.ReactNode {
  return (
    <BaseToggleGroup
      data-slot="toggle-group"
      className={cn("flex w-fit items-center gap-1", className)}
      {...props}
    >
      {children}
    </BaseToggleGroup>
  );
}
