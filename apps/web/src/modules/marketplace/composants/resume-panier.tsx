"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { nombreArticles, totalPanier, usePanier } from "@/modules/marketplace/panier";

/** Barre du panier, en bas de la vitrine et des fiches produits. */
export function ResumePanier({ slug, devise }: { slug: string; devise: Devise }) {
  const lignes = usePanier(slug);
  if (lignes.length === 0) return null;
  const nombre = nombreArticles(lignes);
  return (
    <div className="sticky bottom-4 z-10 flex justify-center">
      <Link
        href={`/restaurants/${slug}/panier`}
        className="inline-flex items-center gap-3 rounded-full bg-marque px-6 py-3 font-semibold text-sur-marque shadow-lg hover:bg-marque-survol"
      >
        <ShoppingBag className="size-5" aria-hidden />
        Voir le panier ({nombre} article{nombre > 1 ? "s" : ""}) ·{" "}
        {formaterMontant(totalPanier(lignes), devise)}
      </Link>
    </div>
  );
}
