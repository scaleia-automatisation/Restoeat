"use client";

import Link from "next/link";
import { useState } from "react";
import type { Devise } from "@restoeat/shared";
import { Bouton } from "@/components/ui";
import type { ProduitCaisse } from "@/modules/commandes/requetes";
import { ComposerProduit } from "@/modules/commandes/composants/composer-produit";
import { ajouterAuPanier } from "@/modules/marketplace/panier";

/** Ajout d'un produit au panier depuis sa fiche : composition si besoin, sinon ajout direct. */
export function AjoutProduit({
  slug,
  devise,
  produit,
  commandeOuverte,
}: {
  slug: string;
  devise: Devise;
  produit: ProduitCaisse;
  commandeOuverte: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [ajoute, setAjoute] = useState(false);
  const aComposer = produit.variantes.length > 0 || produit.etapes.length > 0;

  if (!commandeOuverte) return null;
  if (!produit.disponible) {
    return (
      <p className="text-sm text-texte-doux">
        Bientôt de retour : ce produit n&apos;est pas disponible pour le moment.
      </p>
    );
  }

  function ajouterDirect() {
    ajouterAuPanier(slug, {
      produitId: produit.id,
      varianteId: null,
      quantite: 1,
      instructions: "",
      options: [],
      nom: produit.nom,
      details: [],
      prixUnitaire: produit.prix,
    });
    setAjoute(true);
  }

  return (
    <div className="flex flex-col gap-2">
      <Bouton type="button" onClick={aComposer ? () => setOuvert(true) : ajouterDirect}>
        {aComposer ? "Choisir et ajouter au panier" : "Ajouter au panier"}
      </Bouton>
      {ajoute ? (
        <p role="status" className="text-sm text-succes">
          Ajouté au panier.{" "}
          <Link href={`/restaurants/${slug}/panier`} className="font-medium underline">
            Voir le panier
          </Link>
        </p>
      ) : null}
      {ouvert ? (
        <ComposerProduit
          produit={produit}
          devise={devise}
          onFermer={() => setOuvert(false)}
          onAjouter={(ligne) => {
            ajouterAuPanier(slug, ligne);
            setOuvert(false);
            setAjoute(true);
          }}
        />
      ) : null}
    </div>
  );
}
