"use client";

import { useState, useTransition } from "react";
import { X } from "lucide-react";
import { completerMontant, montantPourSaisie, type Devise } from "@restoeat/shared";
import { Champ } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Une variante d'un produit : son nom et son prix s'enregistrent en quittant le champ. */
export function LigneVariante({
  variante,
  produit,
  devise,
  symbole,
  enregistrer,
  supprimer,
}: {
  variante: { nom: string; prix: number };
  produit: string;
  devise: Devise;
  symbole: string;
  enregistrer: (saisie: { nom: string; prix: string }) => Promise<EtatFormulaire>;
  supprimer: () => Promise<void>;
}) {
  const [saisie, setSaisie] = useState({
    nom: variante.nom,
    prix: montantPourSaisie(variante.prix, devise),
  });
  const [enregistree, setEnregistree] = useState(saisie);
  const [etat, setEtat] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();

  function changer(champ: "nom" | "prix", valeur: string) {
    setSaisie((actuelle) => ({ ...actuelle, [champ]: valeur }));
    setEtat(null);
  }

  function quitter() {
    const complete = { nom: saisie.nom.trim(), prix: completerMontant(saisie.prix, devise) };
    setSaisie(complete);
    if (complete.nom === enregistree.nom && complete.prix === enregistree.prix) return;
    demarrer(async () => {
      const resultat = await enregistrer(complete).catch(() => null);
      setEtat(
        resultat ?? {
          ok: false,
          erreur: {
            code: "SERVICE_INDISPONIBLE",
            message: "Enregistrement impossible. Vérifiez internet.",
          },
        },
      );
      if (resultat?.ok) setEnregistree(complete);
    });
  }

  const champs = etat?.erreur?.champs;
  return (
    <li aria-label={`${produit}, ${enregistree.nom}`} className="flex flex-col gap-1">
      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem_2.25rem] items-start gap-2">
        <Champ
          libelle="Variante"
          value={saisie.nom}
          onChange={(evenement) => changer("nom", evenement.target.value)}
          onBlur={quitter}
          erreur={champs?.nom}
        />
        <Champ
          libelle={`Prix (${symbole})`}
          inputMode="decimal"
          value={saisie.prix}
          onChange={(evenement) => changer("prix", evenement.target.value)}
          onBlur={quitter}
          erreur={champs?.prix}
          className="text-right tabular-nums"
        />
        <button
          type="button"
          onClick={() => demarrer(supprimer)}
          aria-label={`Supprimer la variante ${enregistree.nom} de ${produit}`}
          title="Supprimer la variante"
          className="mt-7 flex size-9 items-center justify-center rounded-lg text-texte-doux hover:bg-surface-relief hover:text-danger"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <p role="status" className="text-xs text-texte-doux empty:hidden">
        {enCours ? "Enregistrement…" : (etat?.message ?? (champs ? null : etat?.erreur?.message))}
      </p>
    </li>
  );
}
