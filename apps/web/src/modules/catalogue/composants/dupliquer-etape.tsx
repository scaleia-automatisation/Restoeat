"use client";

import { useState, useTransition } from "react";
import { Copy } from "lucide-react";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Bouton, Champ, Modale } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";
import type { ProduitEtapes } from "../requetes";

const ETAPES_MAX = 15;

/** Bouton « Dupliquer l'étape » : on coche les produits qui la reçoivent, avec tous ses réglages. */
export function DupliquerEtape({
  titre,
  produits,
  dupliquer,
}: {
  titre: string;
  /** Les autres produits du restaurant. */
  produits: ProduitEtapes[];
  dupliquer: (produits: string[]) => Promise<EtatFormulaire>;
}) {
  const [ouverte, setOuverte] = useState(false);
  const [coches, setCoches] = useState<string[]>([]);
  const [recherche, setRecherche] = useState("");
  const [retour, setRetour] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();

  const texte = recherche.trim().toLocaleLowerCase("fr");
  const visibles = produits.filter(({ nom }) => nom.toLocaleLowerCase("fr").includes(texte));
  const possibles = visibles.filter(({ etapes }) => etapes.length < ETAPES_MAX);
  const toutCoche = possibles.length > 0 && possibles.every(({ id }) => coches.includes(id));

  function ouvrir() {
    setCoches([]);
    setRecherche("");
    setRetour(null);
    setOuverte(true);
  }

  function valider() {
    demarrer(async () => {
      const etat = await dupliquer(coches);
      setRetour(etat);
      if (etat?.ok) setOuverte(false);
    });
  }

  return (
    <div className="mt-3 flex flex-col items-start gap-3">
      <Bouton
        variante="secondaire"
        aria-label={`Dupliquer l'étape ${titre} vers d'autres produits`}
        onClick={ouvrir}
      >
        <Copy className="size-4" aria-hidden />
        Dupliquer l&apos;étape
      </Bouton>
      {ouverte ? null : <RetourFormulaire etat={retour} />}
      {ouverte ? (
        <Modale
          ouverte
          titre={`Dupliquer l'étape « ${titre} »`}
          onFermer={() => setOuverte(false)}
          actions={
            produits.length > 0 ? (
              <Bouton enCours={enCours} disabled={coches.length === 0} onClick={valider}>
                Dupliquer
                {coches.length > 0
                  ? ` sur ${coches.length} produit${coches.length > 1 ? "s" : ""}`
                  : ""}
              </Bouton>
            ) : undefined
          }
        >
          {produits.length === 0 ? (
            <p className="text-texte-doux">
              Créez d&apos;abord un autre produit dans le catalogue.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-texte-doux">
                L&apos;étape est ajoutée à la fin de chaque produit coché, avec ses articles, ses
                groupes et leurs réglages.
              </p>
              <RetourFormulaire etat={retour} />
              {produits.length > 8 ? (
                <Champ
                  libelle="Rechercher un produit"
                  value={recherche}
                  onChange={(evenement) => setRecherche(evenement.target.value)}
                />
              ) : null}
              {possibles.length > 1 ? (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
                  <input
                    type="checkbox"
                    className="size-5 accent-marque"
                    checked={toutCoche}
                    onChange={() => {
                      const ids = possibles.map(({ id }) => id);
                      setCoches(
                        toutCoche
                          ? coches.filter((id) => !ids.includes(id))
                          : [...new Set([...coches, ...ids])],
                      );
                    }}
                  />
                  Tout cocher
                </label>
              ) : null}
              <ul className="max-h-72 divide-y divide-bordure overflow-y-auto rounded-xl border border-bordure">
                {visibles.map(({ id, nom, etapes }) => {
                  const plein = etapes.length >= ETAPES_MAX;
                  const dejaLa = etapes.some(({ libelle }) => libelle.endsWith(` : ${titre}`));
                  return (
                    <li key={id}>
                      <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                        <input
                          type="checkbox"
                          className="size-5 accent-marque"
                          aria-label={nom}
                          checked={coches.includes(id)}
                          disabled={plein}
                          onChange={(evenement) =>
                            setCoches(
                              evenement.target.checked
                                ? [...coches, id]
                                : coches.filter((autre) => autre !== id),
                            )
                          }
                        />
                        <span className="min-w-0 flex-1 break-words">
                          {nom}
                          <span className="block text-xs text-texte-doux">
                            {plein
                              ? `${ETAPES_MAX} étapes, le maximum`
                              : dejaLa
                                ? "A déjà une étape de ce nom"
                                : etapes.length === 0
                                  ? "Aucune étape"
                                  : `${etapes.length} étape${etapes.length > 1 ? "s" : ""}`}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {visibles.length === 0 ? (
                <p className="text-sm text-texte-doux">Aucun produit de ce nom.</p>
              ) : null}
            </div>
          )}
        </Modale>
      ) : null}
    </div>
  );
}
