import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Tableau({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="relative max-w-full overflow-x-auto rounded-2xl border border-bordure bg-surface">
      <table className={cn("w-full text-left text-sm", className)} {...props} />
    </div>
  );
}

export function EnTete({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-bordure bg-surface-relief px-4 py-3 text-xs font-semibold uppercase tracking-wide text-texte-doux",
        className,
      )}
      {...props}
    />
  );
}

export function Cellule({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={cn("border-b border-bordure px-4 py-3 text-texte", className)} {...props} />
  );
}
