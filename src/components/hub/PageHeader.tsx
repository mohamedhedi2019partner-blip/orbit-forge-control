import type { ReactNode } from "react";

export function PageHeader({ title, fr, children }: { title: string; fr: string; children?: ReactNode }) {
  return (
    <header className="mb-6">
      <p className="text-xs font-medium uppercase tracking-wider text-primary" dir="ltr">{fr}</p>
      <h1 className="mt-1 text-2xl font-bold text-foreground sm:text-3xl">{title}</h1>
      {children && <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</div>}
    </header>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="note" className="mb-6 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm leading-relaxed text-foreground">
      {children}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border p-8 text-center">
      <p className="font-semibold text-foreground">{title}</p>
      {children && <p className="mt-1 text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}
