"use client";

import { LoaderCircle, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import type { Devise } from "@restoeat/shared";
import { ComposerProduit } from "@/modules/commandes/composants/composer-produit";
import type { ProduitCaisse } from "@/modules/commandes/requetes";
import { ajouterAuPanier } from "@/modules/marketplace/panier";
import { produitAComposer } from "../actions";

/** Bouton « + » de la carte : ajout direct, ou parcours par étapes pour un produit à composer. */
export function AjoutRapide({
  slug,
  devise,
  produit,
}: {
  slug: string;
  devise: Devise;
  produit: {
    id: string;
    nom: string;
    prix: number;
    disponible: boolean;
    personnalisable: boolean;
  };
}) {
  const [ajoute, setAjoute] = useState(false);
  const [erreur, setErreur] = useState(false);
  const [compose, setCompose] = useState<ProduitCaisse | null>(null);
  const [charge, demarrer] = useTransition();

  function confirmer() {
    setAjoute(true);
    window.setTimeout(() => setAjoute(false), 1500);
  }

  function choisir() {
    setErreur(false);
    if (produit.personnalisable) {
      demarrer(async () => {
        const complet = await produitAComposer(slug, produit.id).catch(() => null);
        if (complet?.disponible) setCompose(complet);
        else setErreur(true);
      });
      return;
    }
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
    confirmer();
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        aria-label={`${produit.personnalisable ? "Composer" : "Ajouter"} ${produit.nom}`}
        aria-busy={charge || undefined}
        disabled={charge || !produit.disponible}
        className="inline-flex size-10 items-center justify-center rounded-full bg-marque text-sur-marque shadow-sm hover:bg-marque-survol disabled:cursor-not-allowed disabled:opacity-40"
        onClick={choisir}
      >
        {charge ? (
          <LoaderCircle className="size-5 animate-spin" aria-hidden />
        ) : ajoute ? (
          "✓"
        ) : (
          <Plus className="size-5" aria-hidden />
        )}
      </button>
      {erreur ? (
        <p role="alert" className="max-w-32 text-right text-xs text-danger">
          Impossible d&apos;ouvrir ce produit. Réessayez.
        </p>
      ) : null}
      {compose ? (
        <ComposerProduit
          produit={compose}
          devise={devise}
          onFermer={() => setCompose(null)}
          onAjouter={(ligne) => {
            ajouterAuPanier(slug, ligne);
            setCompose(null);
            confirmer();
          }}
        />
      ) : null}
    </div>
  );
}
