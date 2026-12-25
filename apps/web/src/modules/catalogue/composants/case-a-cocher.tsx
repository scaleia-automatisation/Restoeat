import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** Case à cocher avec son libellé cliquable. */
export function CaseACocher({
  libelle,
  aide,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { libelle: string; aide?: string }) {
  return (
    <label className={cn("flex items-start gap-2 text-sm", className)}>
      <input type="checkbox" className="mt-0.5 size-4" {...props} />
      <span>
        <span className="font-medium">{libelle}</span>
        {aide ? <span className="block text-texte-doux">{aide}</span> : null}
      </span>
    </label>
  );
}
