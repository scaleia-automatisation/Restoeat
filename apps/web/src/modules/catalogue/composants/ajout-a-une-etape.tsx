"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Bouton, Champ, Selection } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";
import type { ProduitEtapes } from "../requetes";
import { optionsArticlesMin } from "@/lib/options-nombre";

export interface CatalogueEtapes {
  /** Adresse du catalogue du restaurant. */
  chemin: string;
  produits: ProduitEtapes[];
}

const NOUVELLE_ETAPE = "nouvelle";

/** Choix du produit, puis d'une de ses étapes ou d'une nouvelle. */
export function AjoutAUneEtape({
  catalogue,
  ajouter,
  libelle,
  bouton = "Ajouter à l'étape",
  suite = "Réglez maintenant les prix et les quantités sur la fiche du produit.",
  lien = "Régler les prix",
  onFermer,
}: {
  catalogue: CatalogueEtapes;
  /** L'étape est l'identifiant d'une étape du produit, ou celle à créer. */
  ajouter: (
    produitId: string,
    etape: string | { titre: string; choixMin: string },
  ) => Promise<EtatFormulaire>;
  libelle: string;
  bouton?: string;
  /** Ce qu'il reste à faire une fois l'ajout réussi, et le lien pour le faire. */
  suite?: string;
  lien?: string;
  onFermer: () => void;
}) {
  const [produitId, setProduitId] = useState("");
  const [etapeChoisie, setEtapeChoisie] = useState("");
  const [titre, setTitre] = useState("");
  const [choixMin, setChoixMin] = useState("1");
  const [etat, setEtat] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();
  const produit = catalogue.produits.find((candidat) => candidat.id === produitId);
  const etape = etapeChoisie || produit?.etapes[0]?.valeur || NOUVELLE_ETAPE;

  if (catalogue.produits.length === 0) {
    return <p className="text-texte-doux">Créez d&apos;abord un produit dans le catalogue.</p>;
  }
  if (etat?.ok && produit) {
    return (
      <div className="flex flex-col gap-4">
        <RetourFormulaire etat={{ ok: true, message: `C'est ajouté à « ${produit.nom} ».` }} />
        <p className="text-sm text-texte-doux">{suite}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`${catalogue.chemin}/produits/${produit.id}`}
            className="inline-flex h-11 items-center rounded-xl bg-marque px-5 font-semibold text-sur-marque hover:bg-marque-survol focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
          >
            {lien}
          </Link>
          <Bouton variante="secondaire" onClick={onFermer}>
            Rester ici
          </Bouton>
        </div>
      </div>
    );
  }

  function valider() {
    demarrer(async () => {
      setEtat(
        etape === NOUVELLE_ETAPE
          ? await ajouter(produitId, { titre, choixMin })
          : await ajouter(produitId, etape),
      );
    });
  }

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(evenement) => {
        evenement.preventDefault();
        if (produit) valider();
      }}
    >
      <p className="break-words font-medium">{libelle}</p>
      <RetourFormulaire etat={etat} />
      <Selection
        libelle="1. Choisissez le produit"
        options={[
          { valeur: "", libelle: "Choisissez un produit" },
          ...catalogue.produits.map(({ id, nom }) => ({ valeur: id, libelle: nom })),
        ]}
        value={produitId}
        onChange={(evenement) => {
          setProduitId(evenement.target.value);
          setEtapeChoisie("");
          setEtat(null);
        }}
      />
      {produit ? (
        <Selection
          libelle="2. Choisissez l'étape de ce produit"
          options={[
            ...produit.etapes,
            { valeur: NOUVELLE_ETAPE, libelle: "Créer une nouvelle étape" },
          ]}
          value={etape}
          onChange={(evenement) => setEtapeChoisie(evenement.target.value)}
        />
      ) : null}
      {produit && etape === NOUVELLE_ETAPE ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ
            libelle="Titre de l'étape"
            placeholder="Choisis ta base"
            value={titre}
            erreur={erreurChamp(etat, "titre")}
            onChange={(evenement) => setTitre(evenement.target.value)}
          />
          <Selection
            libelle="Articles minimum requis"
            aide="0 : étape facultative"
            options={optionsArticlesMin()}
            value={choixMin}
            erreur={erreurChamp(etat, "choixMin")}
            onChange={(evenement) => setChoixMin(evenement.target.value)}
          />
        </div>
      ) : null}
      <div>
        <Bouton type="submit" enCours={enCours} disabled={!produit}>
          {bouton}
        </Bouton>
      </div>
    </form>
  );
}
