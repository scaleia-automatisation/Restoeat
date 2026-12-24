"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { Carte, TitreCarte } from "@/components/ui";
import { ListeChoix } from "@/modules/commandes/composants/liste-choix";
import { nombreArticles, totalPanier, usePanier } from "@/modules/marketplace/panier";
import { VignettePlat } from "@/modules/marketplace/composants/vignette-plat";

/** Récapitulatif de la commande en cours, en tête de la colonne latérale de la vitrine. */
export function RecapCommande({
  slug,
  devise,
  images,
}: {
  slug: string;
  devise: Devise;
  /** URL de l'image de chaque produit, par identifiant. */
  images: Record<string, string>;
}) {
  const lignes = usePanier(slug);
  const montant = (valeur: number) => formaterMontant(valeur, devise);
  const nombre = nombreArticles(lignes);
  return (
    <Carte role="region" aria-labelledby="titre-recap-commande">
      <TitreCarte id="titre-recap-commande" className="flex items-center gap-2">
        <ShoppingBag className="size-4" aria-hidden />
        Votre commande
      </TitreCarte>
      {lignes.length === 0 ? (
        <p className="mt-3 text-sm text-texte-doux">
          Votre panier est vide. Ajoutez des plats depuis la carte.
        </p>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-bordure" aria-label="Récapitulatif de la commande">
            {lignes.map((ligne) => (
              <li key={ligne.cleLocale} className="flex items-center gap-3 py-2 text-sm">
                <VignettePlat url={images[ligne.produitId]} className="size-12" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 text-base font-bold break-words">
                      {ligne.quantite} × {ligne.nom}
                    </span>
                    <span className="shrink-0 font-semibold">
                      {montant(ligne.prixUnitaire * ligne.quantite)}
                    </span>
                  </span>
                  <ListeChoix lignes={ligne.details} />
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between font-bold">
            <span>
              Total ({nombre} article{nombre > 1 ? "s" : ""})
            </span>
            <span>{montant(totalPanier(lignes))}</span>
          </p>
          <Link
            href={`/restaurants/${slug}/panier`}
            className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-marque px-4 py-2.5 font-semibold text-sur-marque hover:bg-marque-survol"
          >
            Commander
          </Link>
        </>
      )}
    </Carte>
  );
}
