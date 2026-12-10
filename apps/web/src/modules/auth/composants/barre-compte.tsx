import Link from "next/link";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/marque/logo";
import { Bouton } from "@/components/ui";
import type { UtilisateurConnecte } from "@/lib/auth/utilisateur";
import { seDeconnecter } from "../actions";
import { MenuCompteMobile, type LienCompte } from "./menu-compte-mobile";

/** Barre supérieure des pages connectées (compte, administration). */
export function BarreCompte({ utilisateur }: { utilisateur: UtilisateurConnecte }) {
  const nom = [utilisateur.prenom, utilisateur.nom].filter(Boolean).join(" ") || utilisateur.email;
  const liens: LienCompte[] = [
    ...(utilisateur.roles.includes("super_admin")
      ? [{ href: "/admin", libelle: "Administration" }]
      : []),
    { href: "/app", libelle: "Mes restaurants" },
  ];
  return (
    <header className="border-b border-bordure bg-surface">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="inline-flex shrink-0 items-center" aria-label="Accueil">
          <Logo className="h-8 sm:h-9" prioritaire />
        </Link>
        <nav className="flex items-center gap-1 text-sm" aria-label="Navigation du compte">
          {/* Ordinateur et tablette : liens en ligne. Téléphone : menu repliable. */}
          <div className="hidden items-center gap-1 md:flex">
            {liens.map((lien) => (
              <Link
                key={lien.href}
                href={lien.href}
                className="rounded-lg px-3 py-2 font-medium whitespace-nowrap hover:bg-surface-relief"
              >
                {lien.libelle}
              </Link>
            ))}
            <Link
              href="/compte"
              className="max-w-48 truncate rounded-lg px-3 py-2 font-medium hover:bg-surface-relief"
            >
              {nom ?? "Mon compte"}
            </Link>
            <form action={seDeconnecter}>
              <Bouton type="submit" variante="fantome" taille="petite" aria-label="Se déconnecter">
                <LogOut className="size-4" aria-hidden />
                Déconnexion
              </Bouton>
            </form>
          </div>
          <MenuCompteMobile
            nom={nom ?? ""}
            liens={[...liens, { href: "/compte", libelle: "Mon compte" }]}
          />
        </nav>
      </div>
    </header>
  );
}
