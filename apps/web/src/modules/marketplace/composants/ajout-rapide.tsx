"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { ajouterAuPanier } from "@/modules/marketplace/panier";

/** Bouton « + » de la carte pour un produit sans composition. */
export function AjoutRapide({
  slug,
  produit,
}: {
  slug: string;
  produit: { id: string; nom: string; prix: number };
}) {
  const [ajoute, setAjoute] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Ajouter ${produit.nom}`}
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-marque text-sur-marque shadow-sm hover:bg-marque-survol"
      onClick={() => {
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
        window.setTimeout(() => setAjoute(false), 1500);
      }}
    >
      {ajoute ? "✓" : <Plus className="size-5" aria-hidden />}
    </button>
  );
}
