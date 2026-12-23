"use client";

import { useActionState, useState, useTransition } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { ChampPhoto } from "@/components/formulaire/champ-photo";
import {
  Bouton,
  Carte,
  Champ,
  DescriptionCarte,
  Modale,
  Selection,
  TitreCarte,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import type { EtatFormulaire } from "@/lib/formulaire";
import {
  ajouterAuGroupe,
  creerGroupe,
  enregistrerArticle,
  retirerDuGroupe,
  supprimerArticle,
  supprimerGroupe,
} from "../articles";
import type { Article, GroupeArticles } from "../requetes";
import { CaseACocher } from "./case-a-cocher";
import { FormulaireSimple } from "./formulaire-simple";
import { VignetteArticle } from "./vignette-article";

type Source = { articles: string[] } | { groupe: string };

/** Étapes du produit ouvert, où l'on peut ajouter des articles ou un groupe. */
interface Cible {
  etapes: { valeur: string; libelle: string }[];
  ajouter: (etapeId: string, source: Source) => Promise<EtatFormulaire>;
}

/** Articles (avec photo) et groupes du restaurant ; sur la fiche d'un produit, on les ajoute à une étape. */
export function BibliothequeArticles({
  restaurantId,
  articles,
  groupes,
  cible,
}: {
  restaurantId: string;
  articles: Article[];
  groupes: GroupeArticles[];
  cible?: Cible;
}) {
  const [selection, setSelection] = useState<string[]>([]);
  const [recherche, setRecherche] = useState("");
  const [modifie, setModifie] = useState<string | null>(null);
  const [retourArticles, setRetourArticles] = useState<EtatFormulaire>(null);
  const [retourGroupes, setRetourGroupes] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();

  const parId = new Map(articles.map((article) => [article.id, article]));
  // Un article supprimé entre-temps quitte la sélection.
  const choisis = selection.filter((id) => parId.has(id));
  const filtre = recherche.trim().toLocaleLowerCase("fr");
  const visibles = articles.filter((article) =>
    article.nom.toLocaleLowerCase("fr").includes(filtre),
  );
  const enModification = modifie ? parId.get(modifie) : undefined;

  function lancer(
    action: () => Promise<EtatFormulaire>,
    afficher: (etat: EtatFormulaire) => void,
    ensuite?: () => void,
  ) {
    demarrer(async () => {
      const resultat = await action();
      afficher(resultat);
      if (resultat?.ok) ensuite?.();
    });
  }

  return (
    <>
      <Carte role="region" aria-label="Articles">
        <TitreCarte>Articles</TitreCarte>
        <DescriptionCarte>
          {cible
            ? "Cochez des articles, puis ajoutez-les à une étape de ce produit ou à un groupe."
            : "Pain noir, poulet, sauce… Cochez des articles pour les ranger dans un groupe."}
        </DescriptionCarte>
        <div className="mt-4 rounded-xl border border-bordure p-3">
          <FormulaireArticle
            nom="Nouvel article"
            action={enregistrerArticle.bind(null, restaurantId, null)}
            libelleBouton="Créer l'article"
          />
        </div>

        {articles.length > 8 ? (
          <div className="mt-4">
            <Champ
              libelle="Rechercher un article"
              type="search"
              value={recherche}
              onChange={(evenement) => setRecherche(evenement.target.value)}
            />
          </div>
        ) : null}
        <ul
          className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
          aria-label="Liste des articles"
        >
          {visibles.map((article) => {
            const coche = choisis.includes(article.id);
            return (
              <li
                key={article.id}
                className={cn(
                  "relative overflow-hidden rounded-xl border",
                  coche ? "border-marque ring-2 ring-marque" : "border-bordure",
                )}
              >
                <label className="relative flex h-full cursor-pointer flex-col has-focus-visible:ring-4 has-focus-visible:ring-focus">
                  <input
                    type="checkbox"
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                    aria-label={article.nom}
                    checked={coche}
                    onChange={() =>
                      setSelection(
                        coche
                          ? choisis.filter((id) => id !== article.id)
                          : [...choisis, article.id],
                      )
                    }
                  />
                  <VignetteArticle image={article.image} className="h-24 w-full" />
                  <span className="break-words p-2 pr-10 text-sm font-medium">{article.nom}</span>
                </label>
                {coche ? (
                  <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-marque p-1 text-sur-marque">
                    <Check className="size-4" aria-hidden />
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => setModifie(article.id)}
                  aria-label={`Modifier l'article ${article.nom}`}
                  className="absolute bottom-0.5 right-0.5 flex size-9 items-center justify-center rounded-lg text-texte-doux hover:bg-surface-relief"
                >
                  <Pencil className="size-4" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
        {articles.length === 0 ? (
          <p className="mt-2 text-sm text-texte-doux">
            Aucun article pour l&apos;instant. Créez par exemple « Pain noir » et « Pain rouge ».
          </p>
        ) : null}

        <div className="mt-4 flex flex-col gap-3">
          <RetourFormulaire etat={retourArticles} />
          {choisis.length > 0 ? (
            <div
              role="group"
              aria-label="Articles cochés"
              className="flex flex-col gap-3 rounded-xl bg-surface-relief p-3"
            >
              <p className="text-sm font-semibold">
                {choisis.length} article{choisis.length > 1 ? "s" : ""} coché
                {choisis.length > 1 ? "s" : ""}
              </p>
              {cible ? (
                <Destination
                  libelle="Étape"
                  options={cible.etapes}
                  bouton="Ajouter à l'étape"
                  vide="Créez d'abord une étape plus haut."
                  enCours={enCours}
                  onValider={(etape) =>
                    lancer(
                      () => cible.ajouter(etape, { articles: choisis }),
                      setRetourArticles,
                      () => setSelection([]),
                    )
                  }
                />
              ) : null}
              <Destination
                libelle="Groupe"
                options={groupes.map((groupe) => ({ valeur: groupe.id, libelle: groupe.nom }))}
                bouton="Ajouter au groupe"
                vide="Aucun groupe : créez-en un plus bas pour y ranger ces articles."
                enCours={enCours}
                onValider={(groupe) =>
                  lancer(
                    () => ajouterAuGroupe(restaurantId, groupe, choisis),
                    setRetourArticles,
                    () => setSelection([]),
                  )
                }
              />
            </div>
          ) : null}
        </div>
      </Carte>

      <Carte role="region" aria-label="Groupes">
        <TitreCarte>Groupes</TitreCarte>
        <DescriptionCarte>
          {cible
            ? "Un groupe ajoute tous ses articles à une étape en une fois. Les prix se règlent ensuite dans l'étape, pour ce produit seulement."
            : "Un groupe réunit des articles, par exemple « Base pain burger » avec pain noir et pain rouge."}
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireSimple
            nom="Nouveau groupe"
            action={creerGroupe.bind(null, restaurantId)}
            libelleBouton="Créer le groupe"
            champs={[{ type: "texte", name: "nom", libelle: "Nom du groupe" }]}
          />
        </div>
        <div className="mt-4 empty:hidden">
          <RetourFormulaire etat={retourGroupes} />
        </div>
        <ul className="mt-4 flex flex-col gap-3" aria-label="Liste des groupes">
          {groupes.map((groupe) => (
            <li
              key={groupe.id}
              aria-label={groupe.nom}
              className="flex flex-col gap-3 rounded-xl border border-bordure p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{groupe.nom}</h3>
                <button
                  type="button"
                  disabled={enCours}
                  onClick={() =>
                    lancer(() => supprimerGroupe(restaurantId, groupe.id), setRetourGroupes)
                  }
                  aria-label={`Supprimer le groupe ${groupe.nom}`}
                  title="Supprimer le groupe (ses articles restent)"
                  className="flex size-9 items-center justify-center rounded-lg text-texte-doux hover:bg-surface-relief hover:text-danger"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
              {groupe.articles.length === 0 ? (
                <p className="text-sm text-texte-doux">
                  Groupe vide : cochez des articles plus haut, puis « Ajouter au groupe ».
                </p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {groupe.articles.map((id) => {
                    const article = parId.get(id);
                    if (!article) return null;
                    return (
                      <li
                        key={id}
                        className="flex items-center gap-2 rounded-full bg-surface-relief py-1 pl-1 text-sm"
                      >
                        <VignetteArticle image={article.image} className="size-7 rounded-full" />
                        {article.nom}
                        <button
                          type="button"
                          disabled={enCours}
                          onClick={() =>
                            lancer(
                              () => retirerDuGroupe(restaurantId, groupe.id, id),
                              setRetourGroupes,
                            )
                          }
                          aria-label={`Retirer ${article.nom} du groupe ${groupe.nom}`}
                          className="flex size-8 items-center justify-center rounded-full text-texte-doux hover:text-danger"
                        >
                          <X className="size-4" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {cible && groupe.articles.length > 0 ? (
                <Destination
                  libelle="Étape"
                  options={cible.etapes}
                  bouton="Ajouter à l'étape"
                  vide="Créez d'abord une étape plus haut."
                  enCours={enCours}
                  onValider={(etape) =>
                    lancer(() => cible.ajouter(etape, { groupe: groupe.id }), setRetourGroupes)
                  }
                />
              ) : null}
            </li>
          ))}
        </ul>
      </Carte>

      {enModification ? (
        <Modale ouverte titre="Modifier l'article" onFermer={() => setModifie(null)}>
          <div className="flex flex-col gap-4">
            <VignetteArticle image={enModification.image} className="size-28 rounded-xl" />
            <FormulaireArticle
              key={enModification.id}
              nom="Article"
              article={enModification}
              action={enregistrerArticle.bind(null, restaurantId, enModification.id)}
              libelleBouton="Enregistrer"
              onEnregistre={() => setModifie(null)}
            />
            <div className="border-t border-bordure pt-4">
              <Bouton
                variante="danger"
                taille="petite"
                enCours={enCours}
                onClick={() =>
                  lancer(
                    () => supprimerArticle(restaurantId, enModification.id),
                    setRetourArticles,
                    () => setModifie(null),
                  )
                }
              >
                Supprimer l&apos;article
              </Bouton>
              <p className="mt-2 text-sm text-texte-doux">
                Il sera aussi retiré des groupes et des étapes de tous les produits.
              </p>
            </div>
          </div>
        </Modale>
      ) : null}
    </>
  );
}

/** Liste déroulante et bouton : « à quelle étape ? » ou « dans quel groupe ? ». */
function Destination({
  libelle,
  options,
  bouton,
  vide,
  enCours,
  onValider,
}: {
  libelle: string;
  options: { valeur: string; libelle: string }[];
  bouton: string;
  vide: string;
  enCours: boolean;
  onValider: (valeur: string) => void;
}) {
  const [choisie, setChoisie] = useState("");
  if (options.length === 0) return <p className="text-sm text-texte-doux">{vide}</p>;
  // La première option est prise tant que rien d'autre n'est choisi.
  const valeur = options.some((option) => option.valeur === choisie) ? choisie : options[0]!.valeur;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1 sm:max-w-sm">
        <Selection
          libelle={libelle}
          options={options}
          value={valeur}
          onChange={(evenement) => setChoisie(evenement.target.value)}
        />
      </div>
      <Bouton variante="secondaire" enCours={enCours} onClick={() => onValider(valeur)}>
        {bouton}
      </Bouton>
    </div>
  );
}

function FormulaireArticle({
  nom,
  article,
  action: actionServeur,
  libelleBouton,
  onEnregistre,
}: {
  nom: string;
  article?: Article;
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  libelleBouton: string;
  onEnregistre?: () => void;
}) {
  const [etat, action, enCours] = useActionState(
    async (precedent: EtatFormulaire, formData: FormData) => {
      const resultat = await actionServeur(precedent, formData);
      if (resultat?.ok) onEnregistre?.();
      return resultat;
    },
    null,
  );
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form action={action} noValidate aria-label={nom} className="flex flex-col gap-3">
      <RetourFormulaire etat={etat} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ
          libelle="Nom de l'article"
          name="nom"
          defaultValue={saisies?.nom ?? article?.nom}
          erreur={erreurChamp(etat, "nom")}
        />
        <ChampPhoto libelle={article?.image ? "Remplacer la photo" : "Photo"} name="image" />
      </div>
      {article?.image ? <CaseACocher libelle="Retirer la photo" name="retirerImage" /> : null}
      <div>
        <Bouton type="submit" variante="secondaire" enCours={enCours}>
          {libelleBouton}
        </Bouton>
      </div>
    </form>
  );
}
