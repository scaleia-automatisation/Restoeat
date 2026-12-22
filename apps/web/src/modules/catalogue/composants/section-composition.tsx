import { ArrowDown, ArrowUp, Lock, X } from "lucide-react";
import { DEVISES, formaterMontant, type Devise } from "@restoeat/shared";
import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import {
  ajouterChoix,
  ajouterEtape,
  ajouterIngredient,
  ajouterVariante,
  appliquerModele,
  creerModele,
  deplacerEtape,
  retirerIngredient,
  supprimerChoix,
  supprimerEtape,
  supprimerVariante,
} from "../compositions";
import type { CompositionProduit } from "../requetes";
import { FormulaireSimple, type ChampSimple } from "./formulaire-simple";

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
  autresProduits,
  modeles,
  avance,
  variantesIngredients,
  modelesActifs,
}: {
  restaurantId: string;
  produitId: string;
  devise: Devise;
  composition: CompositionProduit;
  autresProduits: { valeur: string; libelle: string }[];
  modeles: { id: string; nom: string; nombreEtapes: number }[];
  avance: boolean;
  variantesIngredients: boolean;
  modelesActifs: boolean;
}) {
  const symbole = DEVISES[devise].symbole;
  const nomProduitLie = new Map(autresProduits.map((produit) => [produit.valeur, produit.libelle]));
  const peutAjouterEtape = avance
    ? composition.etapes.length < 15
    : composition.etapes.length === 0;
  const champsEtape: ChampSimple[] = avance
    ? [
        { type: "texte", name: "titre", libelle: "Titre de l'étape" },
        {
          type: "liste",
          name: "type",
          libelle: "Type",
          options: [
            { valeur: "composition", libelle: "Composition" },
            { valeur: "supplements", libelle: "Suppléments" },
          ],
          defaut: "composition",
        },
        { type: "texte", name: "choixMin", libelle: "Minimum", inputMode: "numeric" },
        {
          type: "texte",
          name: "choixMax",
          libelle: "Maximum",
          inputMode: "numeric",
          aide: "Vide : sans limite",
        },
        { type: "case", name: "obligatoire", libelle: "Obligatoire" },
        { type: "cache", name: "description", valeur: "" },
      ]
    : [
        { type: "texte", name: "titre", libelle: "Titre de la liste", defaut: "Suppléments" },
        { type: "cache", name: "type", valeur: "supplements" },
        { type: "cache", name: "choixMin", valeur: "" },
        { type: "cache", name: "choixMax", valeur: "" },
        { type: "cache", name: "description", valeur: "" },
      ];

  return (
    <>
      <Carte>
        <TitreCarte className="flex items-center gap-2">
          Étapes et suppléments {avance ? null : <BadgeFormulePro />}
        </TitreCarte>
        <DescriptionCarte>
          {avance
            ? "Jusqu'à 15 étapes : choix du pain, cuisson, boisson du menu, suppléments payants… Le prix du client est recalculé à chaque commande."
            : "Une liste de suppléments simples par produit. Les étapes de composition, les quantités et les menus sont disponibles en Premium."}
        </DescriptionCarte>
        <ol className="mt-4 flex flex-col gap-4">
          {composition.etapes.map((etape, index) => (
            <li key={etape.id} className="rounded-xl border border-bordure p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-texte-doux">{index + 1}.</span>
                <h3 className="font-semibold">{etape.titre}</h3>
                <Badge>{etape.type === "composition" ? "Composition" : "Suppléments"}</Badge>
                {etape.obligatoire ? <Badge ton="info">Obligatoire</Badge> : null}
                <span className="text-xs text-texte-doux">
                  {etape.choixMax === null
                    ? `${etape.choixMin} choix minimum`
                    : `${etape.choixMin} à ${etape.choixMax} choix`}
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
              <ul className="mt-2 flex flex-col gap-1" aria-label={`Choix de ${etape.titre}`}>
                {etape.choix.map((choix) => (
                  <li key={choix.id} className="flex items-center gap-2 text-sm">
                    <span className="flex-1">
                      {choix.nom}
                      {choix.quantiteMax > 1 ? ` (× ${choix.quantiteMax} max.)` : ""}
                      {choix.produitLieId
                        ? ` → ${nomProduitLie.get(choix.produitLieId) ?? "produit"}`
                        : ""}
                    </span>
                    <span className="tabular-nums text-texte-doux">
                      {choix.prixSupplement === 0
                        ? "Gratuit"
                        : `+ ${formaterMontant(choix.prixSupplement, devise)}`}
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
              <div className="mt-3">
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
                      inputMode: "decimal",
                      aide: "Vide : gratuit",
                    },
                    ...(avance
                      ? ([
                          {
                            type: "texte",
                            name: "quantiteMax",
                            libelle: "Quantité max.",
                            inputMode: "numeric",
                          },
                          {
                            type: "liste",
                            name: "produitLieId",
                            libelle: "Produit du menu",
                            options: [{ valeur: "", libelle: "Aucun" }, ...autresProduits],
                          },
                        ] satisfies ChampSimple[])
                      : []),
                  ]}
                />
              </div>
            </li>
          ))}
        </ol>
        {peutAjouterEtape ? (
          <div className="mt-4">
            <FormulaireSimple
              nom="Nouvelle étape"
              action={ajouterEtape.bind(null, restaurantId, produitId)}
              libelleBouton={avance ? "Ajouter l'étape" : "Créer la liste"}
              champs={champsEtape}
            />
          </div>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte className="flex items-center gap-2">
          Variantes {variantesIngredients ? null : <BadgeFormulePro />}
        </TitreCarte>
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
                    inputMode: "decimal",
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
