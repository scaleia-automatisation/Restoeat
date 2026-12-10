"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/**
 * Lien de l'en-tête présenté comme un bouton, avec l'état actif (page en cours) mis en avant.
 * « principal » : bouton plein, pour l'action mise en avant (ex. Espace restaurant).
 */
export function LienEnTete({
  href,
  children,
  principal = false,
  className,
}: {
  href: string;
  children: React.ReactNode;
  principal?: boolean;
  className?: string;
}) {
  const chemin = usePathname();
  const actif = chemin === href || chemin.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={actif ? "page" : undefined}
      className={cn(
        "inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold whitespace-nowrap transition-colors",
        "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
        principal
          ? "bg-marque text-sur-marque shadow-sm hover:bg-marque-survol"
          : actif
            ? "bg-surface-relief text-marque"
            : "text-texte hover:bg-surface-relief hover:text-marque",
        className,
      )}
    >
      {children}
    </Link>
  );
}
