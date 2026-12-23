"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, LayoutDashboard } from "lucide-react";
import { Bouton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ecranParent, pasVersEcranPrecedent } from "./retour";

/** API Navigation du navigateur : absente des navigateurs plus anciens. */
interface HistoriqueNavigateur {
  entries(): { url: string | null }[];
  currentEntry: { index: number } | null;
}

function pasEnArriere(): number | null {
  const historique = (window as { navigation?: HistoriqueNavigateur }).navigation;
  if (!historique?.currentEntry) return window.history.length > 1 ? -1 : null;
  return pasVersEcranPrecedent(
    historique.entries().map((entree) => entree.url),
    historique.currentEntry.index,
  );
}

/** « Retour » : écran précédent, ou `repli` quand la page a été ouverte directement. */
export function BoutonRetour({ repli, className }: { repli: string; className?: string }) {
  const router = useRouter();
  return (
    <Bouton
      variante="secondaire"
      className={cn("font-semibold", className)}
      onClick={() => {
        const pas = pasEnArriere();
        if (pas === null) {
          router.push(repli);
          return;
        }
        // Next.js réaffiche l'écran tel qu'il était : on relit ses données (commandes, stocks…).
        window.addEventListener("popstate", () => setTimeout(() => router.refresh()), {
          once: true,
        });
        window.history.go(pas);
      }}
    >
      <ArrowLeft className="size-5" aria-hidden />
      Retour
    </Bouton>
  );
}

export function LienTableauDeBord({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex h-11 items-center gap-2 rounded-xl bg-marque px-4 text-sm font-semibold text-sur-marque shadow-sm transition-colors hover:bg-marque-survol focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
    >
      <LayoutDashboard className="size-5" aria-hidden />
      Tableau de bord
    </Link>
  );
}

/**
 * Boutons en haut de chaque page d'un espace connecté, sauf sur son tableau de bord.
 * `tableauDeBord` est null quand la personne n'a pas le droit de le voir.
 */
export function BarreNavigation({
  base,
  tableauDeBord,
}: {
  base: string;
  tableauDeBord: string | null;
}) {
  const chemin = usePathname();
  if (chemin === tableauDeBord) return null;
  return (
    <div className="flex flex-wrap gap-3 print:hidden">
      <BoutonRetour repli={ecranParent(chemin, base, tableauDeBord ?? "/app")} />
      {tableauDeBord ? <LienTableauDeBord href={tableauDeBord} /> : null}
    </div>
  );
}
