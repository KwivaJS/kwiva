import type { ReactNode } from "react";
// Reference accordion over Base UI.

import { Icon } from "../../icons";
import { cn } from "../../utils";
import { BaseAccordion } from "../base-ui";

export const Accordion = BaseAccordion.Root;

export function AccordionItem({
  className,
  ...props
}: BaseAccordion.Item.Props): ReactNode {
  return (
    <BaseAccordion.Item
      data-slot="accordion-item"
      className={cn("border-b last:border-b-0", className)}
      {...props}
    />
  );
}

export function AccordionTrigger({
  className,
  children,
  ...props
}: BaseAccordion.Trigger.Props): ReactNode {
  return (
    <BaseAccordion.Header className="flex">
      <BaseAccordion.Trigger
        data-slot="accordion-trigger"
        className={cn(
          "flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium transition-all outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50",
          className
        )}
        {...props}
      >
        {children}
        <Icon
          name="chevron-right"
          className="pointer-events-none size-4 shrink-0 translate-y-0.5 transition-transform duration-200 group-data-open/accordion-item:rotate-90"
        />
      </BaseAccordion.Trigger>
    </BaseAccordion.Header>
  );
}

export function AccordionContent({
  className,
  children,
  ...props
}: BaseAccordion.Panel.Props): ReactNode {
  return (
    <BaseAccordion.Panel
      data-slot="accordion-content"
      className={cn(
        "overflow-hidden text-sm data-open:animate-accordion-down data-closed:animate-accordion-up",
        className
      )}
      {...props}
    >
      <div className="h-(--accordion-panel-height) pt-0 pb-4">{children}</div>
    </BaseAccordion.Panel>
  );
}
