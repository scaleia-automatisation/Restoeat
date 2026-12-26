import Link from "next/link";
import { MonitorSmartphone, ShoppingBasket } from "lucide-react";
import { cn } from "@/lib/cn";

const ONGLETS = [
  { cle: "caisse", libelle: "Caisse", segment: "", Icone: ShoppingBasket },
  { cle: "borne", libelle: "Borne", segment: "/borne", Icone: MonitorSmartphone },
] as const;

/** Titre de la prise de commande et, à droite, ses onglets : la caisse ou la borne du client. */
export function EnTeteNouvelleCommande({
  slug,
  actif,
}: {
  slug: string;
  actif: (typeof ONGLETS)[number]["cle"];
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Nouvelle commande</h1>
      <nav
        aria-label="Affichage de la commande"
        className="grid w-full grid-cols-2 gap-1 rounded-xl bg-surface-relief p-1 sm:flex sm:w-fit"
      >
        {ONGLETS.map(({ cle, libelle, segment, Icone }) => (
          <Link
            key={cle}
            href={`/app/${slug}/nouvelle-commande${segment}`}
            aria-current={cle === actif ? "page" : undefined}
            className={cn(
              "flex h-11 items-center justify-center gap-2 rounded-lg font-semibold sm:px-6",
              "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
              cle === actif ? "bg-marque text-sur-marque" : "text-texte hover:bg-surface",
            )}
          >
            <Icone className="size-5" aria-hidden />
            {libelle}
          </Link>
        ))}
      </nav>
    </div>
  );
}
