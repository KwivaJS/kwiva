// Reference detail header card: square avatar, title, status, meta, actions.

import type { ReactNode } from "react";

import {
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Card,
  CardContent,
  Icon,
  initials,
} from "@kwivajs/ui-kit";

export function DetailHeader({
  title,
  subtitle,
  status,
  meta = [],
  avatar,
  onEdit,
  actions,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly status?: string;
  readonly meta?: readonly string[];
  readonly avatar?: string;
  readonly onEdit?: () => void;
  readonly actions?: ReactNode;
}): ReactNode {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <Avatar className="size-14 shrink-0 rounded-xl">
            {avatar !== undefined && (
              <img
                src={avatar}
                alt={title}
                className="rounded-xl object-contain p-1"
              />
            )}
            <AvatarFallback className="rounded-xl text-base font-semibold">
              {initials(title)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg leading-none font-semibold">{title}</h1>
              {status !== undefined && (
                <Badge
                  variant="outline"
                  className="rounded-md px-2 py-0.5 text-xs font-medium"
                >
                  {status}
                </Badge>
              )}
            </div>
            {subtitle !== undefined && (
              <p className="text-sm text-muted-foreground">{subtitle}</p>
            )}
            {meta.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {meta.map((entry) => (
                  <span key={entry} className="flex items-center gap-1.5">
                    <Icon name="note" className="size-3.5" />
                    {entry}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {onEdit !== undefined && (
            <Button className="gap-1.5" onClick={onEdit}>
              <Icon name="pencil" />
              Edit
            </Button>
          )}
          <Button variant="outline" size="icon" aria-label="More actions">
            <Icon name="dots" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
