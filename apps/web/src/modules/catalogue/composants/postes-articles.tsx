"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { PostesArticles } from "@/modules/preparation/requetes";
import { CaseACocher } from "./case-a-cocher";

/** null : pas de formule Premium, ou aucun poste créé. */
const ContextePostes = createContext<PostesArticles | null>(null);

export function FournisseurPostesArticles({
  valeur,
  children,
}: {
  valeur: PostesArticles | null;
  children: ReactNode;
}) {
  return <ContextePostes value={valeur}>{children}</ContextePostes>;
}

/** Bloc « Postes de préparation » de la fiche d'un article, comme sur la fiche d'un produit (R5.24). */
export function ChampPostesArticle({
  articleId,
  saisis,
}: {
  articleId?: string;
  /** Cases cochées avant une erreur de saisie. */
  saisis?: string[];
}) {
  const contexte = useContext(ContextePostes);
  if (!contexte) return null;
  const enregistres = (articleId && contexte.parArticle[articleId]) || [];
  const coches = saisis ?? enregistres;
  return (
    <fieldset className="rounded-xl border border-bordure p-3">
      <legend className="px-1 text-sm font-semibold">Postes de préparation</legend>
      {/* Dit au serveur que le bloc était affiché : aucune case cochée veut alors dire « aucun poste ». */}
      <input type="hidden" name="postesAffiches" value="oui" />
      <p className="text-sm text-texte-doux">
        Qui prépare cet article ? Quand un client le choisit, il s&apos;affiche sur l&apos;écran des
        postes cochés. Sans poste, il suit le produit.
      </p>
      <div className="mt-2 flex flex-wrap gap-x-6">
        {contexte.postes
          .filter((poste) => poste.actif || enregistres.includes(poste.id))
          .map((poste) => (
            <CaseACocher
              key={poste.id}
              className="min-h-11 items-center"
              name="postes"
              value={poste.id}
              libelle={poste.nom}
              defaultChecked={coches.includes(poste.id)}
            />
          ))}
      </div>
    </fieldset>
  );
}

/** Postes d'un article, sous son nom dans la bibliothèque. */
export function PastillesPostes({ articleId }: { articleId: string }) {
  const contexte = useContext(ContextePostes);
  const siens = contexte?.parArticle[articleId] ?? [];
  const postes = contexte?.postes.filter((poste) => siens.includes(poste.id)) ?? [];
  if (postes.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1 px-2 pb-2">
      {postes.map((poste) => (
        <span
          key={poste.id}
          className="rounded-full px-2 py-0.5 text-xs font-medium text-white"
          style={{ backgroundColor: poste.couleur }}
        >
          {poste.nom}
        </span>
      ))}
    </span>
  );
}
