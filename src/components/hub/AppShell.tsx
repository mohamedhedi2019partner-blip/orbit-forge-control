import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

const nav = [
  { to: "/", ar: "الرئيسية", fr: "Accueil", icon: "◎" },
  { to: "/integrations", ar: "التكاملات", fr: "Intégrations", icon: "⧉" },
  { to: "/workflows", ar: "المسار", fr: "Workflows", icon: "⇢" },
  { to: "/run", ar: "تنفيذ", fr: "Run", icon: "▶" },
  { to: "/activity", ar: "السجل", fr: "Activité", icon: "☰" },
  { to: "/setup", ar: "الإعداد", fr: "Config", icon: "⚙" },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background pb-24 text-foreground md:pb-0">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 font-bold">
            <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">AI</span>
            <span dir="ltr">AI Hub</span>
          </Link>
          <nav aria-label="التنقل الرئيسي" className="hidden gap-1 md:flex">
            {nav.map((n) => (
              <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }}
                className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                activeProps={{ className: "bg-secondary text-foreground" }}>
                {n.ar}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
      <nav aria-label="التنقل السفلي" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-border bg-card md:hidden">
        {nav.map((n) => (
          <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }}
            className="flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground"
            activeProps={{ className: "text-primary", "aria-current": "page" }}>
            <span aria-hidden className="text-lg">{n.icon}</span>
            {n.ar}
          </Link>
        ))}
      </nav>
    </div>
  );
}
