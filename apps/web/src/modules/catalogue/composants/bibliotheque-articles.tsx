"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type ReactNode } from "react";
import { Check, Copy, ListPlus, Pencil, Plus, Trash2, X } from "lucide-react";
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
  dupliquerArticle,
  dupliquerGroupe,
  enregistrerArticle,
  renommerGroupe,
  retirerDuGroupe,
  supprimerArticle,
  supprimerGroupe,
  type ResultatCopie,
} from "../articles";
import { ajouterALEtape, ajouterANouvelleEtape } from "../compositions";
import type { Article, GroupeArticles, ProduitEtapes } from "../requetes";
import { CaseACocher } from "./case-a-cocher";
import { FormulaireSimple } from "./formulaire-simple";
import { VignetteArticle } from "./vignette-article";

type Source = { articles: string[] } | { groupe: string };

/** Étapes du produit ouvert, où l'on peut ajouter des articles ou un groupe. */
interface Cible {
  etapes: { valeur: string; libelle: string }[];
  ajouter: (etapeId: string, source: Source) => Promise<EtatFormulaire>;
}

interface CatalogueEtapes {
  chemin: string;
  produits: ProduitEtapes[];
}

/** Articles (avec photo) et groupes du restaurant ; sur la fiche d'un produit, on les ajoute à une étape. */
export function BibliothequeArticles({
  restaurantId,
  articles,
  groupes,
  cible,
  catalogue,
}: {
  restaurantId: string;
  articles: Article[];
  groupes: GroupeArticles[];
  /** Sur la fiche d'un produit. */
  cible?: Cible;
  /** Hors d'une fiche produit : on choisit le produit, puis l'étape. */
  catalogue?: CatalogueEtapes;
}) {
  const [selection, setSelection] = useState<string[]>([]);
  const [recherche, setRecherche] = useState("");
  const [modifie, setModifie] = useState<string | null>(null);
  const [groupeModifie, setGroupeModifie] = useState<string | null>(null);
  const [groupeAGarnir, setGroupeAGarnir] = useState<string | null>(null);
  const [versEtape, setVersEtape] = useState<{ source: Source; libelle: string } | null>(null);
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
  const groupeEnModification = groupes.find((groupe) => groupe.id === groupeModifie);
  const groupeOuvert = groupes.find((groupe) => groupe.id === groupeAGarnir);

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

  /** Duplique, puis ouvre la copie pour changer son nom. */
  function dupliquer(
    action: () => Promise<ResultatCopie>,
    afficher: (etat: EtatFormulaire) => void,
    ouvrir: (id: string) => void,
  ) {
    demarrer(async () => {
      const { etat, id } = await action();
      afficher(etat);
      if (id) ouvrir(id);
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
            action={enregistrerArticle.bind(null, restaurantId, null, null)}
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
              <TuileArticle
                key={article.id}
                article={article}
                coche={coche}
                onBasculer={() =>
                  setSelection(
                    coche ? choisis.filter((id) => id !== article.id) : [...choisis, article.id],
                  )
                }
              >
                <div className="flex justify-end px-0.5 pb-0.5">
                  <BoutonIcone
                    libelle={`Dupliquer l'article ${article.nom}`}
                    disabled={enCours}
                    onClick={() =>
                      dupliquer(
                        () => dupliquerArticle(restaurantId, article.id),
                        setRetourArticles,
                        setModifie,
                      )
                    }
                  >
                    <Copy className="size-4" aria-hidden />
                  </BoutonIcone>
                  <BoutonIcone
                    libelle={`Modifier l'article ${article.nom}`}
                    onClick={() => setModifie(article.id)}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </BoutonIcone>
                </div>
              </TuileArticle>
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
              {catalogue ? (
                <div>
                  <Bouton
                    variante="secondaire"
                    onClick={() =>
                      setVersEtape({
                        source: { articles: choisis },
                        libelle: choisis.map((id) => parId.get(id)!.nom).join(", "),
                      })
                    }
                  >
                    <ListPlus className="size-4" aria-hidden />
                    Ajouter à un produit
                  </Bouton>
                </div>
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
                <div className="flex shrink-0">
                  <BoutonIcone
                    libelle={`Modifier le groupe ${groupe.nom}`}
                    onClick={() => setGroupeModifie(groupe.id)}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </BoutonIcone>
                  <BoutonIcone
                    libelle={`Dupliquer le groupe ${groupe.nom}`}
                    disabled={enCours}
                    onClick={() =>
                      dupliquer(
                        () => dupliquerGroupe(restaurantId, groupe.id),
                        setRetourGroupes,
                        setGroupeModifie,
                      )
                    }
                  >
                    <Copy className="size-4" aria-hidden />
                  </BoutonIcone>
                  <BoutonIcone
                    libelle={`Supprimer le groupe ${groupe.nom}`}
                    titre="Supprimer le groupe (ses articles restent)"
                    disabled={enCours}
                    className="hover:text-danger"
                    onClick={() =>
                      lancer(() => supprimerGroupe(restaurantId, groupe.id), setRetourGroupes)
                    }
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </BoutonIcone>
                </div>
              </div>
              {groupe.articles.length === 0 ? (
                <p className="text-sm text-texte-doux">Groupe vide : ajoutez-y des articles.</p>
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
              <div className="flex flex-wrap gap-2">
                <Bouton
                  variante="secondaire"
                  taille="petite"
                  aria-label={`Ajouter un article au groupe ${groupe.nom}`}
                  onClick={() => setGroupeAGarnir(groupe.id)}
                >
                  <Plus className="size-4" aria-hidden />
                  Ajouter un article
                </Bouton>
                {catalogue ? (
                  <Bouton
                    variante="secondaire"
                    taille="petite"
                    disabled={groupe.articles.length === 0}
                    title={
                      groupe.articles.length === 0 ? "Ajoutez d'abord des articles" : undefined
                    }
                    aria-label={`Ajouter le groupe ${groupe.nom} à un produit`}
                    onClick={() =>
                      setVersEtape({
                        source: { groupe: groupe.id },
                        libelle: `Groupe « ${groupe.nom} »`,
                      })
                    }
                  >
                    <ListPlus className="size-4" aria-hidden />
                    Ajouter à un produit
                  </Bouton>
                ) : null}
              </div>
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
            <FormulaireArticle
              key={enModification.id}
              nom="Article"
              article={enModification}
              action={enregistrerArticle.bind(null, restaurantId, enModification.id, null)}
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

      {groupeEnModification ? (
        <Modale ouverte titre="Modifier le groupe" onFermer={() => setGroupeModifie(null)}>
          <FormulaireGroupe
            key={groupeEnModification.id}
            nom={groupeEnModification.nom}
            action={renommerGroupe.bind(null, restaurantId, groupeEnModification.id)}
            onEnregistre={(etat) => {
              setRetourGroupes(etat);
              setGroupeModifie(null);
            }}
          />
          <p className="mt-3 text-sm text-texte-doux">
            Pour changer ses articles, utilisez « Ajouter un article » ou la croix de chaque article
            sur le groupe.
          </p>
        </Modale>
      ) : null}

      {groupeOuvert ? (
        <Modale
          ouverte
          titre={`Ajouter à « ${groupeOuvert.nom} »`}
          onFermer={() => setGroupeAGarnir(null)}
        >
          <AjoutAuGroupe
            restaurantId={restaurantId}
            groupe={groupeOuvert}
            articles={articles}
            onAjoute={(etat) => {
              setRetourGroupes(etat);
              setGroupeAGarnir(null);
            }}
          />
        </Modale>
      ) : null}

      {catalogue && versEtape ? (
        <Modale ouverte titre="Ajouter à un produit" onFermer={() => setVersEtape(null)}>
          <AjoutAUneEtape
            restaurantId={restaurantId}
            catalogue={catalogue}
            source={versEtape.source}
            libelle={versEtape.libelle}
            onFermer={() => setVersEtape(null)}
          />
        </Modale>
      ) : null}
    </>
  );
}

const NOUVELLE_ETAPE = "nouvelle";

/** Choix du produit, puis d'une de ses étapes ou d'une nouvelle. */
function AjoutAUneEtape({
  restaurantId,
  catalogue,
  source,
  libelle,
  onFermer,
}: {
  restaurantId: string;
  catalogue: CatalogueEtapes;
  source: Source;
  libelle: string;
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
        <p className="text-sm text-texte-doux">
          Réglez maintenant les prix et les quantités sur la fiche du produit.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`${catalogue.chemin}/produits/${produit.id}`}
            className="inline-flex h-11 items-center rounded-xl bg-marque px-5 font-semibold text-sur-marque hover:bg-marque-survol focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
          >
            Régler les prix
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
          ? await ajouterANouvelleEtape(restaurantId, produitId, { titre, choixMin }, source)
          : await ajouterALEtape(restaurantId, produitId, etape, source),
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
          <Champ
            libelle="Articles minimum requis"
            aide="0 : étape facultative"
            inputMode="numeric"
            value={choixMin}
            erreur={erreurChamp(etat, "choixMin")}
            onChange={(evenement) => setChoixMin(evenement.target.value)}
          />
        </div>
      ) : null}
      <div>
        <Bouton type="submit" enCours={enCours} disabled={!produit}>
          Ajouter à l&apos;étape
        </Bouton>
      </div>
    </form>
  );
}

/** Article en vignette à cocher ; les boutons éventuels passent sous son nom. */
function TuileArticle({
  article,
  coche,
  onBasculer,
  children,
}: {
  article: Article;
  coche: boolean;
  onBasculer: () => void;
  children?: ReactNode;
}) {
  return (
    <li
      className={cn(
        "relative flex flex-col overflow-hidden rounded-xl border",
        coche ? "border-marque ring-2 ring-marque" : "border-bordure",
      )}
    >
      <label className="relative flex flex-1 cursor-pointer flex-col has-focus-visible:ring-4 has-focus-visible:ring-focus">
        <input
          type="checkbox"
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          aria-label={article.nom}
          checked={coche}
          onChange={onBasculer}
        />
        <VignetteArticle image={article.image} className="h-24 w-full" />
        <span className="break-words p-2 text-sm font-medium">{article.nom}</span>
      </label>
      {coche ? (
        <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-marque p-1 text-sur-marque">
          <Check className="size-4" aria-hidden />
        </span>
      ) : null}
      {children}
    </li>
  );
}

function BoutonIcone({
  libelle,
  titre,
  className,
  children,
  ...props
}: {
  libelle: string;
  /** Infobulle, si elle en dit plus que le libellé. */
  titre?: string;
  className?: string;
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={libelle}
      title={titre ?? libelle}
      className={cn(
        "flex size-9 items-center justify-center rounded-lg text-texte-doux hover:bg-surface-relief disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** Contenu de « Ajouter un article » : cocher des articles existants, ou en créer un. */
function AjoutAuGroupe({
  restaurantId,
  groupe,
  articles,
  onAjoute,
}: {
  restaurantId: string;
  groupe: GroupeArticles;
  articles: Article[];
  onAjoute: (etat: EtatFormulaire) => void;
}) {
  const [coches, setCoches] = useState<string[]>([]);
  const [retour, setRetour] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();
  const disponibles = articles.filter((article) => !groupe.articles.includes(article.id));

  function ajouter() {
    demarrer(async () => {
      const etat = await ajouterAuGroupe(restaurantId, groupe.id, coches);
      if (etat?.ok) onAjoute(etat);
      else setRetour(etat);
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {disponibles.length > 0 ? (
        <section className="flex flex-col gap-3" aria-label="Articles existants">
          <h3 className="font-semibold">Choisir parmi vos articles</h3>
          <ul className="grid max-h-72 grid-cols-2 gap-3 overflow-y-auto p-0.5 sm:grid-cols-3">
            {disponibles.map((article) => {
              const coche = coches.includes(article.id);
              return (
                <TuileArticle
                  key={article.id}
                  article={article}
                  coche={coche}
                  onBasculer={() =>
                    setCoches(
                      coche ? coches.filter((id) => id !== article.id) : [...coches, article.id],
                    )
                  }
                />
              );
            })}
          </ul>
          <RetourFormulaire etat={retour} />
          <div>
            <Bouton enCours={enCours} disabled={coches.length === 0} onClick={ajouter}>
              Ajouter au groupe{coches.length > 0 ? ` (${coches.length})` : ""}
            </Bouton>
          </div>
        </section>
      ) : null}
      <section
        className={cn(
          "flex flex-col gap-3",
          disponibles.length > 0 && "border-t border-bordure pt-4",
        )}
        aria-label="Créer un article"
      >
        <h3 className="font-semibold">Créer un nouvel article</h3>
        <FormulaireArticle
          nom="Nouvel article du groupe"
          action={enregistrerArticle.bind(null, restaurantId, null, groupe.id)}
          libelleBouton="Créer et ajouter au groupe"
          onEnregistre={onAjoute}
        />
      </section>
    </div>
  );
}

function FormulaireGroupe({
  nom,
  action: actionServeur,
  onEnregistre,
}: {
  nom: string;
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  onEnregistre: (etat: EtatFormulaire) => void;
}) {
  const [etat, action, enCours] = useActionState(
    async (precedent: EtatFormulaire, formData: FormData) => {
      const resultat = await actionServeur(precedent, formData);
      if (resultat?.ok) onEnregistre(resultat);
      return resultat;
    },
    null,
  );
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form action={action} noValidate aria-label="Groupe" className="flex flex-col gap-3">
      <RetourFormulaire etat={etat} />
      <Champ
        libelle="Nom du groupe"
        name="nom"
        defaultValue={saisies?.nom ?? nom}
        erreur={erreurChamp(etat, "nom")}
      />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer
        </Bouton>
      </div>
    </form>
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
  onEnregistre?: (etat: EtatFormulaire) => void;
}) {
  const [etat, action, enCours] = useActionState(
    async (precedent: EtatFormulaire, formData: FormData) => {
      const resultat = await actionServeur(precedent, formData);
      if (resultat?.ok) onEnregistre?.(resultat);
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
        <ChampPhoto
          libelle={article?.image ? "Remplacer la photo" : "Photo"}
          name="image"
          actuelle={article?.image}
        />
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
