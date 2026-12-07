import { statusLabels, type IntegrationStatus } from "@/lib/hub-data";
import { cn } from "@/lib/utils";

const styles: Record<IntegrationStatus, string> = {
  not_verified: "bg-warning/15 text-warning border-warning/30",
  configured: "bg-primary/15 text-primary border-primary/30",
  verified: "bg-success/15 text-success border-success/30",
  error: "bg-destructive/15 text-destructive border-destructive/30",
};

export function StatusBadge({ status }: { status: IntegrationStatus }) {
  const l = statusLabels[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium", styles[status])}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {l.ar} <span dir="ltr" className="opacity-75">/ {l.en}</span>
    </span>
  );
}
