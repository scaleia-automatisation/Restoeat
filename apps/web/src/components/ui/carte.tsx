import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Carte({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-2xl border border-bordure bg-surface p-5 shadow-sm", className)}
      {...props}
    />
  );
}

export function TitreCarte({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-base font-semibold text-texte", className)} {...props} />;
}

export function DescriptionCarte({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("mt-1 text-sm text-texte-doux", className)} {...props} />;
}
