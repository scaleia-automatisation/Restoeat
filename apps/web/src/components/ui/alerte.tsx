import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

const tons = {
  info: { classes: "bg-info-doux text-info", Icone: Info },
  succes: { classes: "bg-succes-doux text-succes", Icone: CircleCheck },
  alerte: { classes: "bg-alerte-doux text-alerte", Icone: TriangleAlert },
  danger: { classes: "bg-danger-doux text-danger", Icone: CircleAlert },
} as const;

export function Alerte({
  ton = "info",
  children,
  className,
}: {
  ton?: keyof typeof tons;
  children: ReactNode;
  className?: string;
}) {
  const { classes, Icone } = tons[ton];
  return (
    <div
      role={ton === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm font-medium",
        classes,
        className,
      )}
    >
      <Icone className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}
