import { Link } from "@kwivajs/ui";
import { LifeBuoy, MessagesSquare, ShieldCheck, Ticket } from "lucide-react";
import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./ui/card";

/** Split auth layout: brand panel on desktop, form card on the right. */
export function AuthShell({
  title,
  description,
  children,
  footer,
  icon,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
  icon: ReactNode;
}) {
  return (
    <section className="mx-auto grid w-full max-w-5xl items-center gap-10 py-4 lg:grid-cols-[1fr_minmax(0,26rem)] lg:py-10">
      <div className="relative hidden min-h-[30rem] flex-col justify-between overflow-hidden rounded-2xl border bg-muted/40 p-8 lg:flex">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--color-muted),transparent_60%)]" />
        <div className="relative space-y-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <LifeBuoy className="size-5" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            Support that feels calm.
          </h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            Tickets, conversations and activity in one place, rendered on the
            server and navigated like an app.
          </p>
        </div>
        <ul className="relative space-y-3 text-sm">
          <li className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-md border bg-background">
              <Ticket className="size-4 text-muted-foreground" />
            </span>
            Triage tickets with status and priority filters
          </li>
          <li className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-md border bg-background">
              <MessagesSquare className="size-4 text-muted-foreground" />
            </span>
            Reply, attach files and follow the thread
          </li>
          <li className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-md border bg-background">
              <ShieldCheck className="size-4 text-muted-foreground" />
            </span>
            Role-aware workspace access
          </li>
        </ul>
      </div>

      <Card className="mx-auto w-full max-w-md lg:mx-0">
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            {icon}
          </div>
          <CardTitle className="text-xl">{title}</CardTitle>
          <p className="text-sm text-muted-foreground">{description}</p>
        </CardHeader>
        <CardContent>{children}</CardContent>
        <CardFooter className="mt-2 text-sm text-muted-foreground">
          {footer}
          <Link
            to="/"
            className="ml-auto font-medium text-foreground hover:underline"
          >
            Home
          </Link>
        </CardFooter>
      </Card>
    </section>
  );
}
