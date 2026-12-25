"use client";

import { useActionState, useState, useTransition, type ReactNode } from "react";
import { Check } from "lucide-react";
import { ChampPhoto } from "@/components/formulaire/champ-photo";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Bouton, Champ } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { EtatFormulaire } from "@/lib/formulaire";
import { enregistrerArticle, type DestinationArticle } from "../articles";
import type { Article } from "../requetes";
import { CaseACocher } from "./case-a-cocher";
import { ChampPostesArticle, PastillesPostes } from "./postes-articles";
import { VignetteArticle } from "./vignette-article";

/** Article en vignette à cocher ; les boutons éventuels passent sous son nom. */
export function TuileArticle({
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
        <PastillesPostes articleId={article.id} />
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

/** Nom, photo et postes d'un article, à créer ou à modifier. */
export function FormulaireArticle({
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
      <ChampPostesArticle
        key={saisies?.postes}
        articleId={article?.id}
        saisis={saisies?.postes?.split(",")}
      />
      <div>
        <Bouton type="submit" enCours={enCours}>
          {libelleBouton}
        </Bouton>
      </div>
    </form>
  );
}

/** Fenêtre « Ajouter un article » : cocher des articles existants, ou en créer un. */
export function ChoisirArticles({
  restaurantId,
  disponibles,
  destination,
  lieu,
  ajouter,
  onAjoute,
}: {
  restaurantId: string;
  /** Articles qui ne sont pas encore dans le groupe ou l'étape. */
  disponibles: Article[];
  /** Où ranger l'article créé ici. */
  destination: DestinationArticle;
  /** « au groupe » ou « à l'étape ». */
  lieu: string;
  ajouter: (articles: string[]) => Promise<EtatFormulaire>;
  onAjoute: (etat: EtatFormulaire) => void;
}) {
  const [coches, setCoches] = useState<string[]>([]);
  const [retour, setRetour] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();

  function valider() {
    demarrer(async () => {
      const etat = await ajouter(coches);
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
            <Bouton enCours={enCours} disabled={coches.length === 0} onClick={valider}>
              Ajouter {lieu}
              {coches.length > 0 ? ` (${coches.length})` : ""}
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
          nom="Nouvel article à ajouter"
          action={enregistrerArticle.bind(null, restaurantId, null, destination)}
          libelleBouton={`Créer et ajouter ${lieu}`}
          onEnregistre={onAjoute}
        />
      </section>
    </div>
  );
}
