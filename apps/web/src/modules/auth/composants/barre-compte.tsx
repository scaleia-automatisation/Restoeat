import Link from "next/link";
import { ChefHat, LogOut } from "lucide-react";
import { Bouton } from "@/components/ui";
import type { UtilisateurConnecte } from "@/lib/auth/utilisateur";
import { seDeconnecter } from "../actions";

/** Barre supérieure des pages connectées (compte, administration). */
export function BarreCompte({ utilisateur }: { utilisateur: UtilisateurConnecte }) {
  const nom = [utilisateur.prenom, utilisateur.nom].filter(Boolean).join(" ") || utilisateur.email;
  return (
    <header className="border-b border-bordure bg-surface">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-2 font-bold">
          <span className="inline-flex size-8 items-center justify-center rounded-lg bg-marque text-sur-marque">
            <ChefHat className="size-4" aria-hidden />
          </span>
          Restoeat
        </Link>
        <nav className="flex items-center gap-1 text-sm" aria-label="Navigation du compte">
          {utilisateur.roles.includes("super_admin") ? (
            <Link
              href="/admin"
              className="rounded-lg px-3 py-2 font-medium hover:bg-surface-relief"
            >
              Administration
            </Link>
          ) : null}
          <Link href="/app" className="rounded-lg px-3 py-2 font-medium hover:bg-surface-relief">
            <span className="hidden sm:inline">Mes </span>restaurants
          </Link>
          <Link href="/compte" className="rounded-lg px-3 py-2 font-medium hover:bg-surface-relief">
            <span className="hidden sm:inline">{nom}</span>
            <span className="sm:hidden">Compte</span>
          </Link>
          <form action={seDeconnecter}>
            <Bouton type="submit" variante="fantome" taille="petite" aria-label="Se déconnecter">
              <LogOut className="size-4" aria-hidden />
              <span className="hidden sm:inline">Déconnexion</span>
            </Bouton>
          </form>
        </nav>
      </div>
    </header>
  );
}
