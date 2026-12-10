import Link from "next/link";
import { Logo } from "@/components/marque/logo";
import { LienEnTete } from "@/components/navigation/lien-en-tete";
import { MenuMobile } from "@/components/navigation/menu-mobile";

const LIENS = [
  { href: "/restaurants", libelle: "Restaurants" },
  { href: "/compte/commandes", libelle: "Mes commandes" },
  { href: "/app", libelle: "Espace restaurant", principal: true },
];

/** En-tête des pages publiques : petit logo, liens en boutons, menu repliable sur téléphone. */
export function EnTetePublic() {
  return (
    <header className="sticky top-0 z-30 border-b border-bordure bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex shrink-0 items-center" aria-label="Accueil">
          <Logo variante="empile" className="h-11 md:h-12" prioritaire />
        </Link>
        <nav aria-label="Navigation publique" className="flex items-center">
          <div className="hidden items-center gap-1 md:flex">
            <LienEnTete href="/restaurants">Restaurants</LienEnTete>
            <LienEnTete href="/compte/commandes">Mes commandes</LienEnTete>
            <LienEnTete href="/app" principal className="ml-2">
              Espace restaurant
            </LienEnTete>
          </div>
          <MenuMobile liens={LIENS} />
        </nav>
      </div>
    </header>
  );
}
