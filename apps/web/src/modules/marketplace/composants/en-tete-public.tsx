import Link from "next/link";
import { ChefHat } from "lucide-react";

/** En-tête des pages publiques de la marketplace. */
export function EnTetePublic() {
  return (
    <header className="border-b border-bordure bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold">
          <span className="inline-flex size-8 items-center justify-center rounded-lg bg-marque text-sur-marque">
            <ChefHat className="size-5" aria-hidden />
          </span>
          Restoeat
        </Link>
        <nav
          aria-label="Navigation publique"
          className="flex items-center gap-4 text-sm font-medium"
        >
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
        </nav>
      </div>
    </header>
  );
}
