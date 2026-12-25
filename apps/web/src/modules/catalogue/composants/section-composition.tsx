import { ArrowDown, ArrowUp, Lock, X } from "lucide-react";
import {
  DEVISES,
  formaterMontant,
  formaterMontantDeuxDecimales,
  minimumEtape,
  type Devise,
} from "@restoeat/shared";
import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import {
  ajouterALEtape,
  ajouterChoix,
  ajouterEtape,
  ajouterIngredient,
  ajouterProduitDuMenu,
  ajouterVariante,
  appliquerModele,
  configurerEtape,
  creerModele,
  deplacerEtape,
  dupliquerEtape,
  dupliquerGroupeEtape,
  modifierEtape,
  retirerIngredient,
  supprimerChoix,
  supprimerEtape,
  supprimerVariante,
} from "../compositions";
import type { Article, CompositionProduit, GroupeArticles } from "../requetes";
import { AjoutsEtape } from "./ajouts-etape";
import type { CatalogueEtapes } from "./ajout-a-une-etape";
import { BibliothequeArticles } from "./bibliotheque-articles";
import { DupliquerEtape } from "./dupliquer-etape";
import { FormulaireSimple, type ChampSimple } from "./formulaire-simple";
import { LignesEtape } from "./lignes-etape";
import { TitreBloc } from "./titre-bloc";
import { optionsArticlesMax, optionsArticlesMin } from "@/lib/options-nombre";

/** Champs d'une étape Premium : titre, nombre d'articles minimum requis et maximum. */
function champsEtape(valeurs: { titre: string; minimum: string; maximum: string }): ChampSimple[] {
  return [
    { type: "texte", name: "titre", libelle: "Titre de l'étape", defaut: valeurs.titre },
    {
      type: "liste",
      name: "choixMin",
      libelle: "Articles minimum requis",
      options: optionsArticlesMin(valeurs.minimum),
      defaut: valeurs.minimum,
      aide: "0 : étape facultative",
    },
    {
      type: "liste",
      name: "choixMax",
      libelle: "Articles maximum",
      options: optionsArticlesMax(valeurs.maximum),
      defaut: valeurs.maximum,
    },
    { type: "cache", name: "type", valeur: "composition" },
    { type: "cache", name: "description", valeur: "" },
  ];
}

function BoutonIcone({
  action,
  libelle,
  children,
}: {
  action: () => Promise<void>;
  libelle: string;
  children: React.ReactNode;
}) {
  return (
    <form action={action}>
      <button
        type="submit"
        aria-label={libelle}
        title={libelle}
        className="rounded p-1 text-texte-doux hover:bg-surface-relief"
      >
        {children}
      </button>
    </form>
  );
}

function BadgeFormulePro() {
  return (
    <Badge ton="premium">
      <Lock className="size-3" aria-hidden /> Premium
    </Badge>
  );
}

/** Variantes, étapes de composition, ingrédients et modèles d'un produit (bloc B7). */
export function SectionComposition({
  restaurantId,
  produitId,
  devise,
  composition,
  bibliotheque,
  autresProduits,
  catalogue,
  modeles,
  avance,
  variantesIngredients,
  modelesActifs,
}: {
  restaurantId: string;
  produitId: string;
  devise: Devise;
  composition: CompositionProduit;
  bibliotheque: { articles: Article[]; groupes: GroupeArticles[] };
  autresProduits: { valeur: string; libelle: string }[];
  /** Tous les produits et leurs étapes, pour y dupliquer une étape ou un groupe. */
  catalogue: CatalogueEtapes;
  modeles: { id: string; nom: string; nombreEtapes: number }[];
  avance: boolean;
  variantesIngredients: boolean;
  modelesActifs: boolean;
}) {
  const symbole = DEVISES[devise].symbole;
  const nomProduitLie = new Map(autresProduits.map((produit) => [produit.valeur, produit.libelle]));
  /** Un produit du menu renommé dans l'étape montre aussi son vrai nom. */
  const libelleChoix = ({ nom, produitLieId }: { nom: string; produitLieId: string | null }) => {
    const produitLie = produitLieId ? nomProduitLie.get(produitLieId) : undefined;
    return produitLie && produitLie !== nom ? `${nom} → ${produitLie}` : nom;
  };
  const peutAjouterEtape = avance
    ? composition.etapes.length < 15
    : composition.etapes.length === 0;
  const champsListe: ChampSimple[] = [
    { type: "texte", name: "titre", libelle: "Titre de la liste", defaut: "Suppléments" },
    { type: "cache", name: "type", valeur: "supplements" },
    { type: "cache", name: "choixMin", valeur: "" },
    { type: "cache", name: "choixMax", valeur: "" },
    { type: "cache", name: "description", valeur: "" },
  ];
  // Formule Essentiel : une liste de suppléments simple, sans articles.
  const formulaireChoix = (etape: { id: string; titre: string }) => (
    <FormulaireSimple
      nom={`Nouveau choix pour ${etape.titre}`}
      action={ajouterChoix.bind(null, restaurantId, produitId, etape.id)}
      libelleBouton="Ajouter le choix"
      champs={[
        { type: "texte", name: "nom", libelle: "Choix" },
        {
          type: "texte",
          name: "prixSupplement",
          libelle: `Supplément (${symbole})`,
          montant: devise,
          aide: "Vide : gratuit",
        },
      ]}
    />
  );

  return (
    <>
      <Carte>
        <TitreCarte className="flex items-center gap-2">
          Étapes de personnalisation {avance ? null : <BadgeFormulePro />}
        </TitreCarte>
        <DescriptionCarte>
          {avance
            ? "Jusqu'à 15 étapes que le client parcourt une par une : « Choisis ta base », « Choisis ta viande », « Choisis ta sauce »… Créez les étapes, puis ajoutez un groupe entier ou des articles un par un."
            : "Une liste de suppléments simples par produit. Les étapes de composition, les quantités et les menus sont disponibles en Premium."}
        </DescriptionCarte>
        <ol className="mt-4 flex flex-col gap-4">
          {composition.etapes.map((etape, index) => {
            const minimum = minimumEtape(etape);
            const actifs = etape.choix.filter((choix) => choix.actif).length;
            return (
              <li
                key={etape.id}
                aria-label={`Étape ${index + 1} : ${etape.titre}`}
                className="rounded-xl border border-bordure p-3"
              >
                <div className="-mx-3 -mt-3 flex flex-wrap items-center gap-2 rounded-t-[0.6875rem] bg-marque px-3 py-2 text-sur-marque [&_button:hover]:bg-marque-survol [&_button]:text-sur-marque">
                  <span className="rounded-full bg-sur-marque px-2 py-0.5 text-xs font-semibold text-marque">
                    Étape {index + 1}
                  </span>
                  <h3 className="font-semibold">{etape.titre}</h3>
                  <span className="text-xs">
                    {minimum === 0
                      ? "Facultative"
                      : `${minimum} article${minimum > 1 ? "s" : ""} minimum`}
                    {etape.choixMax === null ? "" : `, ${etape.choixMax} maximum`}
                  </span>
                  <div className="ml-auto flex">
                    <BoutonIcone
                      action={deplacerEtape.bind(null, restaurantId, produitId, etape.id, -1)}
                      libelle={`Monter l'étape ${etape.titre}`}
                    >
                      <ArrowUp className="size-4" aria-hidden />
                    </BoutonIcone>
                    <BoutonIcone
                      action={deplacerEtape.bind(null, restaurantId, produitId, etape.id, 1)}
                      libelle={`Descendre l'étape ${etape.titre}`}
                    >
                      <ArrowDown className="size-4" aria-hidden />
                    </BoutonIcone>
                    <BoutonIcone
                      action={supprimerEtape.bind(null, restaurantId, produitId, etape.id)}
                      libelle={`Supprimer l'étape ${etape.titre}`}
                    >
                      <X className="size-4" aria-hidden />
                    </BoutonIcone>
                  </div>
                </div>
                {minimum > actifs ? (
                  <p className="mt-2 text-sm text-danger">
                    Cette étape demande {minimum} article{minimum > 1 ? "s" : ""} mais n&apos;en
                    propose que {actifs} : ajoutez-en, sinon le produit ne peut pas être commandé.
                  </p>
                ) : null}

                {avance ? (
                  <LignesEtape
                    etapeId={etape.id}
                    catalogue={catalogue}
                    titre={etape.titre}
                    devise={devise}
                    choix={etape.choix.map((choix) => ({
                      ...choix,
                      nom: libelleChoix(choix),
                    }))}
                    enregistrer={configurerEtape.bind(null, restaurantId, produitId, etape.id)}
                    supprimer={supprimerChoix.bind(null, restaurantId, produitId)}
                    dupliquerGroupe={dupliquerGroupeEtape.bind(null, restaurantId)}
                  />
                ) : (
                  <ul className="mt-2 flex flex-col gap-1" aria-label={`Choix de ${etape.titre}`}>
                    {etape.choix.map((choix) => (
                      <li key={choix.id} className="flex items-center gap-2 text-sm">
                        <span className="flex-1">{choix.nom}</span>
                        <span className="tabular-nums text-texte-doux">
                          {choix.prixSupplement === 0
                            ? "Gratuit"
                            : `+ ${formaterMontantDeuxDecimales(choix.prixSupplement, devise)}`}
                        </span>
                        <BoutonIcone
                          action={supprimerChoix.bind(null, restaurantId, produitId, choix.id)}
                          libelle={`Supprimer le choix ${choix.nom}`}
                        >
                          <X className="size-4" aria-hidden />
                        </BoutonIcone>
                      </li>
                    ))}
                  </ul>
                )}

                {avance && variantesIngredients ? (
                  <AjoutsEtape
                    restaurantId={restaurantId}
                    etape={etape}
                    dejaDansEtape={etape.choix.flatMap((choix) => choix.articleId ?? [])}
                    articles={bibliotheque.articles}
                    groupes={bibliotheque.groupes}
                    ajouter={ajouterALEtape.bind(null, restaurantId, produitId, etape.id)}
                  />
                ) : null}

                {avance ? (
                  <DupliquerEtape
                    titre={etape.titre}
                    produits={catalogue.produits.filter((produit) => produit.id !== produitId)}
                    dupliquer={dupliquerEtape.bind(null, restaurantId, produitId, etape.id)}
                  />
                ) : null}

                {avance ? (
                  <div className="mt-3 flex flex-col gap-2 border-t border-bordure pt-3">
                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-marque">
                        Modifier l&apos;étape
                      </summary>
                      <div className="mt-3">
                        <FormulaireSimple
                          nom={`Modifier ${etape.titre}`}
                          action={modifierEtape.bind(null, restaurantId, produitId, etape.id)}
                          libelleBouton="Enregistrer l'étape"
                          champs={champsEtape({
                            titre: etape.titre,
                            minimum: String(minimum),
                            maximum: etape.choixMax === null ? "" : String(etape.choixMax),
                          })}
                        />
                      </div>
                    </details>
                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-marque">
                        Ajouter un produit du menu
                      </summary>
                      <div className="mt-3 flex flex-col gap-2">
                        <p className="text-sm text-texte-doux">
                          Pour une boisson ou un dessert de votre carte, par exemple : il est
                          préparé à son propre poste.
                        </p>
                        <FormulaireSimple
                          nom={`Produit du menu pour ${etape.titre}`}
                          action={ajouterProduitDuMenu.bind(
                            null,
                            restaurantId,
                            produitId,
                            etape.id,
                          )}
                          libelleBouton="Ajouter le produit"
                          champs={[
                            {
                              type: "liste",
                              name: "produitLieId",
                              libelle: "Produit du menu",
                              options: [
                                { valeur: "", libelle: "Choisissez un produit" },
                                ...autresProduits,
                              ],
                            },
                          ]}
                        />
                      </div>
                    </details>
                  </div>
                ) : (
                  <div className="mt-3">{formulaireChoix(etape)}</div>
                )}
              </li>
            );
          })}
        </ol>
        {peutAjouterEtape ? (
          <div className="mt-4">
            <FormulaireSimple
              nom="Nouvelle étape"
              action={ajouterEtape.bind(null, restaurantId, produitId)}
              libelleBouton={avance ? "Ajouter l'étape" : "Créer la liste"}
              champs={avance ? champsEtape({ titre: "", minimum: "1", maximum: "" }) : champsListe}
            />
          </div>
        ) : null}
      </Carte>

      {avance && variantesIngredients ? (
        <BibliothequeArticles
          restaurantId={restaurantId}
          articles={bibliotheque.articles}
          groupes={bibliotheque.groupes}
          cible={{
            etapes: composition.etapes.map((etape, index) => ({
              valeur: etape.id,
              libelle: `Étape ${index + 1} : ${etape.titre}`,
            })),
            ajouter: ajouterALEtape.bind(null, restaurantId, produitId),
          }}
        />
      ) : null}

      <Carte>
        <TitreBloc>Variantes {variantesIngredients ? null : <BadgeFormulePro />}</TitreBloc>
        <DescriptionCarte>
          {variantesIngredients
            ? "Petit, grand, double… Chaque variante a son propre prix, qui remplace celui du produit."
            : "Les variantes (petit, grand, double…) sont disponibles en Premium."}
        </DescriptionCarte>
        {variantesIngredients ? (
          <>
            <ul className="mt-3 flex flex-col gap-1">
              {composition.variantes.map((variante) => (
                <li key={variante.id} className="flex items-center gap-2 text-sm">
                  <span className="flex-1">{variante.nom}</span>
                  <span className="tabular-nums">{formaterMontant(variante.prix, devise)}</span>
                  <BoutonIcone
                    action={supprimerVariante.bind(null, restaurantId, produitId, variante.id)}
                    libelle={`Supprimer la variante ${variante.nom}`}
                  >
                    <X className="size-4" aria-hidden />
                  </BoutonIcone>
                </li>
              ))}
            </ul>
            <div className="mt-3">
              <FormulaireSimple
                nom="Nouvelle variante"
                action={ajouterVariante.bind(null, restaurantId, produitId)}
                libelleBouton="Ajouter la variante"
                champs={[
                  { type: "texte", name: "nom", libelle: "Variante" },
                  {
                    type: "texte",
                    name: "prix",
                    libelle: `Prix (${symbole})`,
                    montant: devise,
                  },
                ]}
              />
            </div>
          </>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte className="flex items-center gap-2">
          Ingrédients {variantesIngredients ? null : <BadgeFormulePro />}
        </TitreCarte>
        <DescriptionCarte>
          {variantesIngredients
            ? "Un ingrédient en rupture rendra ce produit indisponible automatiquement."
            : "Le suivi des ingrédients est disponible en Premium."}
        </DescriptionCarte>
        {variantesIngredients ? (
          <>
            <ul className="mt-3 flex flex-wrap gap-2">
              {composition.ingredients.map((ingredient) => (
                <li
                  key={ingredient.id}
                  className="flex items-center gap-1 rounded-full bg-surface-relief py-0.5 pl-3 pr-1 text-sm"
                >
                  {ingredient.nom}
                  <BoutonIcone
                    action={retirerIngredient.bind(null, restaurantId, produitId, ingredient.id)}
                    libelle={`Retirer l'ingrédient ${ingredient.nom}`}
                  >
                    <X className="size-3" aria-hidden />
                  </BoutonIcone>
                </li>
              ))}
            </ul>
            <div className="mt-3">
              <FormulaireSimple
                nom="Nouvel ingrédient"
                action={ajouterIngredient.bind(null, restaurantId, produitId)}
                libelleBouton="Ajouter l'ingrédient"
                champs={[{ type: "texte", name: "nom", libelle: "Ingrédient" }]}
              />
            </div>
          </>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte className="flex items-center gap-2">
          Modèles de configuration {modelesActifs ? null : <BadgeFormulePro />}
        </TitreCarte>
        <DescriptionCarte>
          {modelesActifs
            ? "Enregistrez les étapes de ce produit comme modèle, ou copiez celles d'un modèle. La copie est indépendante : modifier le modèle ne change pas les produits."
            : "Les modèles réutilisables (« Sauces standard », « Composition burger ») sont disponibles en Premium."}
        </DescriptionCarte>
        {modelesActifs ? (
          <div className="mt-3 flex flex-col gap-4">
            {composition.etapes.length > 0 ? (
              <FormulaireSimple
                nom="Enregistrer comme modèle"
                action={creerModele.bind(null, restaurantId, produitId)}
                libelleBouton="Enregistrer comme modèle"
                champs={[{ type: "texte", name: "nom", libelle: "Nom du modèle" }]}
              />
            ) : null}
            {modeles.length > 0 ? (
              <FormulaireSimple
                nom="Appliquer un modèle"
                action={appliquerModele.bind(null, restaurantId, produitId)}
                libelleBouton="Appliquer"
                champs={[
                  {
                    type: "liste",
                    name: "modeleId",
                    libelle: "Modèle",
                    options: modeles.map((modele) => ({
                      valeur: modele.id,
                      libelle: `${modele.nom} (${modele.nombreEtapes} étape${modele.nombreEtapes > 1 ? "s" : ""})`,
                    })),
                  },
                ]}
              />
            ) : null}
          </div>
        ) : null}
      </Carte>
    </>
  );
}
