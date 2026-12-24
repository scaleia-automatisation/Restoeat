import type { HTMLAttributes } from "react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/cn";

const tons = {
  neutre: "bg-surface-relief text-texte-doux",
  info: "bg-info-doux text-info",
  succes: "bg-succes-doux text-succes",
  alerte: "bg-alerte-doux text-alerte",
  danger: "bg-danger-doux text-danger",
  urgent: "bg-red-600 text-white",
  premium: "bg-premium-doux text-premium",
} as const;

export type TonBadge = keyof typeof tons;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  ton?: TonBadge;
}

export function Badge({ ton = "neutre", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
        tons[ton],
        className,
      )}
      {...props}
    />
  );
}

/** Indique une fonctionnalité réservée à la formule Premium (cadenas). */
export function BadgePremium({ className }: { className?: string }) {
  return (
    <Badge ton="premium" className={className}>
      <Lock className="size-3" aria-hidden />
      Premium
    </Badge>
  );
}
