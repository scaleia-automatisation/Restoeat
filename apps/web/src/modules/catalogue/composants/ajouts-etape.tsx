"use client";

import { useState, useTransition } from "react";
import { FolderPlus, Plus } from "lucide-react";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Bouton, Modale } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";
import type { Article, GroupeArticles } from "../requetes";
import { ChoisirArticles } from "./choisir-articles";
import { VignetteArticle } from "./vignette-article";

/** Boutons d'une étape : un groupe entier en une fois, ou des articles un par un. */
export function AjoutsEtape({
  restaurantId,
  etape,
  dejaDansEtape,
  articles,
  groupes,
  ajouter,
}: {
  restaurantId: string;
  etape: { id: string; titre: string };
  /** Articles déjà proposés dans cette étape. */
  dejaDansEtape: string[];
  articles: Article[];
  groupes: GroupeArticles[];
  ajouter: (source: { articles: string[] } | { groupe: string }) => Promise<EtatFormulaire>;
}) {
  const [fenetre, setFenetre] = useState<"groupe" | "article" | null>(null);
  const [retour, setRetour] = useState<EtatFormulaire>(null);
  const [erreurGroupe, setErreurGroupe] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();
  const parId = new Map(articles.map((article) => [article.id, article]));

  function ouvrir(choix: "groupe" | "article") {
    setRetour(null);
    setErreurGroupe(null);
    setFenetre(choix);
  }

  function terminer(etat: EtatFormulaire) {
    setRetour(etat);
    setFenetre(null);
  }

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Bouton
          variante="secondaire"
          aria-label={`Ajouter un groupe à ${etape.titre}`}
          onClick={() => ouvrir("groupe")}
        >
          <FolderPlus className="size-4" aria-hidden />
          Ajouter un groupe
        </Bouton>
        <Bouton
          variante="secondaire"
          aria-label={`Ajouter un article à ${etape.titre}`}
          onClick={() => ouvrir("article")}
        >
          <Plus className="size-4" aria-hidden />
          Ajouter un article
        </Bouton>
      </div>
      <RetourFormulaire etat={retour} />

      {fenetre === "groupe" ? (
        <Modale
          ouverte
          titre={`Ajouter un groupe à « ${etape.titre} »`}
          onFermer={() => setFenetre(null)}
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm text-texte-doux">
              Tous les articles du groupe entrent dans l&apos;étape en une fois.
            </p>
            <RetourFormulaire etat={erreurGroupe} />
            {groupes.length === 0 ? (
              <p>Aucun groupe pour l&apos;instant. Créez-en un plus bas, dans « Groupes ».</p>
            ) : (
              <ul className="flex flex-col gap-2" aria-label="Groupes à ajouter">
                {groupes.map((groupe) => {
                  const contenu = groupe.articles.flatMap((id) => parId.get(id) ?? []);
                  const complet =
                    contenu.length > 0 &&
                    contenu.every((article) => dejaDansEtape.includes(article.id));
                  return (
                    <li
                      key={groupe.id}
                      className="flex items-center gap-3 rounded-xl border border-bordure p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold">{groupe.nom}</p>
                        <p className="break-words text-sm text-texte-doux">
                          {contenu.length === 0
                            ? "Groupe vide"
                            : contenu.map((article) => article.nom).join(", ")}
                        </p>
                        {contenu.length > 0 ? (
                          <div className="mt-2 flex gap-1">
                            {contenu.slice(0, 5).map((article) => (
                              <VignetteArticle
                                key={article.id}
                                image={article.image}
                                className="size-9 rounded-lg"
                              />
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <Bouton
                        enCours={enCours}
                        disabled={contenu.length === 0 || complet}
                        aria-label={`Ajouter le groupe ${groupe.nom}`}
                        onClick={() =>
                          demarrer(async () => {
                            const etat = await ajouter({ groupe: groupe.id });
                            if (etat?.ok) terminer(etat);
                            else setErreurGroupe(etat);
                          })
                        }
                      >
                        {complet ? "Déjà ajouté" : "Ajouter"}
                      </Bouton>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Modale>
      ) : null}

      {fenetre === "article" ? (
        <Modale
          ouverte
          titre={`Ajouter un article à « ${etape.titre} »`}
          onFermer={() => setFenetre(null)}
        >
          <ChoisirArticles
            restaurantId={restaurantId}
            disponibles={articles.filter((article) => !dejaDansEtape.includes(article.id))}
            destination={{ etape: etape.id }}
            lieu="à l'étape"
            ajouter={(ids) => ajouter({ articles: ids })}
            onAjoute={terminer}
          />
        </Modale>
      ) : null}
    </div>
  );
}
