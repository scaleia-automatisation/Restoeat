import Link from "next/link";
import { CircleUserRound, LogOut } from "lucide-react";
import { Logo } from "@/components/marque/logo";
import { LienEnTete } from "@/components/navigation/lien-en-tete";
import { MenuMobile, type LienMenuMobile } from "@/components/navigation/menu-mobile";
import { Bouton } from "@/components/ui";
import type { UtilisateurConnecte } from "@/lib/auth/utilisateur";
import { seDeconnecter } from "../actions";

/** Barre supérieure des pages connectées (compte, administration). */
export function BarreCompte({ utilisateur }: { utilisateur: UtilisateurConnecte }) {
  const nom = [utilisateur.prenom, utilisateur.nom].filter(Boolean).join(" ") || utilisateur.email;
  const liens: LienMenuMobile[] = [
    ...(utilisateur.roles.includes("super_admin")
      ? [{ href: "/admin", libelle: "Administration" }]
      : []),
    { href: "/app", libelle: "Mes restaurants" },
  ];
  return (
    <header className="sticky top-0 z-30 border-b border-bordure bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="inline-flex shrink-0 items-center" aria-label="Accueil">
          <Logo variante="empile" className="h-11 md:h-12" prioritaire />
        </Link>
        <nav className="flex items-center" aria-label="Navigation du compte">
          {/* Ordinateur et tablette : liens en ligne. Téléphone : menu repliable. */}
          <div className="hidden items-center gap-1 md:flex">
            {liens.map((lien) => (
              <LienEnTete key={lien.href} href={lien.href}>
                {lien.libelle}
              </LienEnTete>
            ))}
            <LienEnTete href="/compte" className="max-w-52">
              <CircleUserRound className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{nom ?? "Mon compte"}</span>
            </LienEnTete>
            <form action={seDeconnecter} className="ml-1">
              <Bouton
                type="submit"
                variante="secondaire"
                className="h-10 font-semibold"
                aria-label="Se déconnecter"
              >
                <LogOut className="size-4" aria-hidden />
                Déconnexion
              </Bouton>
            </form>
          </div>
          <MenuMobile
            entete={nom ?? undefined}
            liens={[...liens, { href: "/compte", libelle: "Mon compte" }]}
          >
            <form action={seDeconnecter}>
              <button
                type="submit"
                aria-label="Se déconnecter"
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-base font-medium hover:bg-surface-relief"
              >
                <LogOut className="size-4" aria-hidden />
                Déconnexion
              </button>
            </form>
          </MenuMobile>
        </nav>
      </div>
    </header>
  );
}
