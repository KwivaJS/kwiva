// Panel page header: the reference 2xl title + description + actions.

import type { ReactNode } from "react";

import { PageHeader } from "@kwivajs/ui-kit";

export function PanelPageHeader({
  title,
  description,
  actions,
  badge,
}: {
  readonly title: string;
  readonly description?: string;
  readonly actions?: ReactNode;
  readonly badge?: ReactNode;
}): ReactNode {
  return (
    <PageHeader
      title={title}
      {...(description !== undefined ? { description } : {})}
      {...(actions !== undefined ? { actions } : {})}
      {...(badge !== undefined ? { badge } : {})}
    />
  );
}
