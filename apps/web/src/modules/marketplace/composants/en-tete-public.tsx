import Link from "next/link";
import { Logo } from "@/components/marque/logo";
import { MenuMobile } from "@/components/navigation/menu-mobile";

const LIENS = [
  { href: "/restaurants", libelle: "Restaurants" },
  { href: "/compte/commandes", libelle: "Mes commandes" },
  { href: "/app", libelle: "Espace restaurant" },
];

/** En-tête des pages publiques de la marketplace. */
export function EnTetePublic() {
  return (
    <header className="border-b border-bordure bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2">
        <Link href="/" className="flex items-center" aria-label="Accueil">
          <Logo variante="empile" className="h-12" prioritaire />
        </Link>
        <nav aria-label="Navigation publique" className="flex items-center text-sm font-medium">
          {/* Ordinateur et tablette : liens en ligne. Téléphone : menu repliable. */}
          <div className="hidden items-center gap-4 md:flex">
            <Link href="/restaurants" className="hover:text-marque">
              Restaurants
            </Link>
            <Link href="/compte/commandes" className="hover:text-marque">
              Mes commandes
            </Link>
            <Link
              href="/app"
              className="rounded-xl border border-bordure px-3 py-1.5 hover:bg-surface-relief"
            >
              Espace restaurant
            </Link>
          </div>
          <MenuMobile liens={LIENS} />
        </nav>
      </div>
    </header>
  );
}
