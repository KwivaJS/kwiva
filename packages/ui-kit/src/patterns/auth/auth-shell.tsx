// Reference auth shell: split marketing column + 380px card. Presentation
// only; @kwivajs/auth owns sessions, redirects and providers.

import type { ReactNode } from "react";

import { cn } from "../../utils";

export function AuthLayout({
  children,
  title,
  subtitle,
  marketing,
  footer,
  brand = "Kwiva",
}: {
  readonly children: ReactNode;
  readonly title: string;
  readonly subtitle?: string;
  readonly marketing?: ReactNode;
  readonly footer?: ReactNode;
  readonly brand?: string;
}): ReactNode {
  return (
    <div className="relative flex min-h-svh flex-col overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 text-neutral-400/70 [background-image:radial-gradient(currentColor_1px,transparent_1px)] [background-size:16px_16px] [mask-image:radial-gradient(700px_circle_at_center,white,transparent)]" />
      <header className="relative z-20 flex h-20 items-center justify-between px-6 lg:px-12">
        <span className="flex items-center gap-2 text-sm font-semibold">
          {brand}
        </span>
        {footer}
      </header>
      <main className="relative z-10 flex flex-1 items-center justify-center px-6 py-8">
        <div className="grid w-full max-w-5xl items-center gap-12 lg:grid-cols-[1fr_380px] lg:gap-16">
          {marketing !== undefined && (
            <section className="hidden lg:block">{marketing}</section>
          )}
          <AuthCard title={title} subtitle={subtitle}>
            {children}
          </AuthCard>
        </div>
      </main>
    </div>
  );
}

export function AuthCard({
  title,
  subtitle,
  children,
  className,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactNode {
  return (
    <div
      className={cn(
        "w-full rounded-2xl border bg-background/90 p-7 shadow-xl backdrop-blur-md sm:p-8",
        className
      )}
    >
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {subtitle !== undefined && (
        <p className="mt-1.5 mb-7 text-sm text-muted-foreground">{subtitle}</p>
      )}
      {children}
    </div>
  );
}

export function SocialButtons({
  providers = ["Google", "GitHub"],
  onSelect,
}: {
  readonly providers?: readonly string[];
  readonly onSelect?: (provider: string) => void;
}): ReactNode {
  if (providers.length === 0) return null;
  return (
    <>
      <div className="grid gap-3">
        {providers.map((provider) => (
          <button
            key={provider}
            type="button"
            onClick={() => onSelect?.(provider)}
            className="inline-flex h-8 w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-2.5 text-sm font-medium transition-colors hover:bg-muted"
          >
            Continue with {provider}
          </button>
        ))}
      </div>
      <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
        <div className="h-px flex-1 bg-border" />
        OR
        <div className="h-px flex-1 bg-border" />
      </div>
    </>
  );
}

export function LegalFooter(): ReactNode {
  return (
    <p className="mt-6 text-center text-xs leading-relaxed text-muted-foreground">
      By continuing, you agree to our Terms and Privacy Policy.
    </p>
  );
}
