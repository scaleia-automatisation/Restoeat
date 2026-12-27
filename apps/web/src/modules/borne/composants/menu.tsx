"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, LoaderCircle, Plus, X } from "lucide-react";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { BIENTOT, VoileBientot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { VignetteArticle } from "@/modules/catalogue/composants/vignette-article";
import { ComposerProduit } from "@/modules/commandes/composants/composer-produit";
import type { ProduitCaisse } from "@/modules/commandes/requetes";
import { produitAComposer } from "@/modules/marketplace/actions";
import type { ProduitBorne, SectionBorne } from "@/modules/marketplace/composants/borne-commande";
import {
  ajouterAuPanier,
  nombreArticles,
  totalPanier,
  usePanier,
} from "@/modules/marketplace/panier";
import { BoutonBorne, BoutonHaut, CARTE, MARGE, PIED } from "./cadre";

/** Le menu : une rubrique à la fois, deux grandes photos par ligne, un seul bouton en bas. */
export function MenuBorne({
  slug,
  panier,
  devise,
  mode,
  sections,
  onQuitter,
  onPanier,
}: {
  slug: string;
  panier: string;
  devise: Devise;
  /** « Sur place » ou « À emporter ». */
  mode: string;
  sections: SectionBorne[];
  onQuitter: () => void;
  onPanier: () => void;
}) {
  const [rubrique, setRubrique] = useState(
    (sections.find(({ fermee }) => !fermee) ?? sections[0]!).id,
  );
  const [compose, setCompose] = useState<ProduitCaisse | null>(null);
  const [charge, setCharge] = useState<string | null>(null);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const contenu = useRef<HTMLElement>(null);
  const onglets = useRef<HTMLElement>(null);
  const lignes = usePanier(panier);
  const nombre = nombreArticles(lignes);
  const montant = (valeur: number) => formaterMontant(valeur, devise);
  const rang = Math.max(
    0,
    sections.findIndex(({ id }) => id === rubrique),
  );
  const section = sections[rang]!;

  // La rubrique choisie reste entière à l'écran, et l'on devine qu'il y en a d'autres.
  useEffect(() => {
    onglets.current
      ?.querySelector("[aria-current=true]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [rubrique]);

  function ouvrir(id: string) {
    setRubrique(id);
    setMessage(null);
    contenu.current?.scrollTo({ top: 0 });
  }

  const ajoute = (nom: string) =>
    setMessage({ texte: `${nom} ajouté à votre commande.`, erreur: false });

  async function choisir(produit: ProduitBorne) {
    setMessage(null);
    if (!produit.personnalisable) {
      ajouterAuPanier(panier, {
        produitId: produit.id,
        varianteId: null,
        quantite: 1,
        instructions: "",
        options: [],
        nom: produit.nom,
        details: [],
        prixUnitaire: produit.prix,
      });
      ajoute(produit.nom);
      return;
    }
    setCharge(produit.id);
    const complet = await produitAComposer(slug, produit.id).catch(() => null);
    setCharge(null);
    if (complet?.disponible) setCompose(complet);
    else
      setMessage({
        texte: `${produit.nom} ne s'ouvre pas pour le moment. Réessayez.`,
        erreur: true,
      });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="rounded-b-[2rem] bg-surface pb-5 shadow-[0_0.75rem_2rem_-1rem_rgb(60_35_20/0.25)]">
        <header className={cn(MARGE, "flex items-center justify-between gap-4 pt-7")}>
          <BoutonHaut onClick={onQuitter}>
            <X className="size-5" aria-hidden />
            Quitter
          </BoutonHaut>
          <p className="text-lg font-bold">{mode}</p>
        </header>

        {sections.length > 1 ? (
          <div className="mt-6 flex items-center gap-1 px-3">
            <Fleche
              libelle="Rubrique précédente"
              disabled={rang === 0}
              onClick={() => ouvrir(sections[rang - 1]!.id)}
            >
              <ChevronLeft className="size-7" aria-hidden />
            </Fleche>
            <nav
              ref={onglets}
              aria-label="Rubriques"
              className="flex min-w-0 flex-1 snap-x gap-1 overflow-x-auto [scrollbar-width:none]"
            >
              {sections.map(({ id, nom, image, fermee }) => (
                <button
                  key={id}
                  type="button"
                  aria-current={id === section.id}
                  onClick={() => ouvrir(id)}
                  className={cn(
                    "flex w-[5.25rem] shrink-0 grow snap-start flex-col items-center gap-2 rounded-3xl px-1.5 py-3 text-center text-base leading-tight transition active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-focus",
                    id === section.id ? "bg-marque font-bold text-sur-marque" : "font-medium",
                  )}
                >
                  <VignetteArticle
                    image={image}
                    className={cn("size-14 rounded-2xl", fermee && "opacity-50")}
                  />
                  <span className="line-clamp-2 w-full break-words">{nom}</span>
                  {fermee ? <span className="text-sm font-normal">{BIENTOT}</span> : null}
                </button>
              ))}
            </nav>
            <Fleche
              libelle="Rubrique suivante"
              disabled={rang === sections.length - 1}
              onClick={() => ouvrir(sections[rang + 1]!.id)}
            >
              <ChevronRight className="size-7" aria-hidden />
            </Fleche>
          </div>
        ) : null}
      </div>

      <main ref={contenu} className={cn(MARGE, "min-h-0 flex-1 overflow-y-auto pb-10 pt-8")}>
        <h1 className="text-4xl font-black leading-none tracking-tight">{section.nom}</h1>
        <p
          role="status"
          className={cn(
            message?.erreur
              ? "mt-5 rounded-3xl bg-danger-doux px-6 py-4 text-lg font-medium text-danger"
              : "sr-only",
          )}
        >
          {message?.texte}
        </p>
        <ul className="mt-6 grid grid-cols-2 gap-4">
          {section.produits.map((produit) => {
            const dansPanier = lignes
              .filter(({ produitId }) => produitId === produit.id)
              .reduce((total, { quantite }) => total + quantite, 0);
            return (
              <li key={produit.id}>
                <button
                  type="button"
                  disabled={!produit.disponible || charge !== null}
                  aria-busy={charge === produit.id || undefined}
                  aria-label={
                    !produit.disponible
                      ? `${produit.nom} : ${BIENTOT}`
                      : produit.personnalisable
                        ? `Composer ${produit.nom}`
                        : `Ajouter ${produit.nom}`
                  }
                  onClick={() => void choisir(produit)}
                  className={cn(
                    CARTE,
                    "relative flex h-full w-full flex-col overflow-hidden text-center transition enabled:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
                    dansPanier > 0 && "border-marque",
                  )}
                >
                  <span className="relative block w-full">
                    <VignetteArticle image={produit.image} className="aspect-[4/3] w-full" />
                    {produit.disponible ? (
                      <span
                        aria-hidden
                        className={cn(
                          "absolute right-3 top-3 flex size-12 items-center justify-center rounded-full text-xl font-extrabold shadow-[0_0.25rem_0.75rem_rgb(0_0_0/0.2)] tabular-nums",
                          dansPanier > 0 ? "bg-texte text-surface" : "bg-marque text-sur-marque",
                        )}
                      >
                        {charge === produit.id ? (
                          <LoaderCircle className="size-6 animate-spin" />
                        ) : dansPanier > 0 ? (
                          dansPanier
                        ) : (
                          <Plus className="size-7" strokeWidth={3} />
                        )}
                      </span>
                    ) : (
                      <VoileBientot />
                    )}
                  </span>
                  <span
                    className={cn(
                      "mt-4 block w-full truncate px-3 font-extrabold tracking-tight",
                      // Un nom long se réduit un peu avant d'être coupé : il tient sur une ligne.
                      produit.nom.length > 15 ? "text-lg" : "text-[1.625rem] leading-7",
                    )}
                  >
                    {produit.nom}
                  </span>
                  {produit.description ? (
                    <DescriptionProduit>{produit.description}</DescriptionProduit>
                  ) : null}
                  <span className="mt-auto block w-full pb-4 pt-3 text-2xl font-extrabold tabular-nums text-marque">
                    {montant(produit.prix)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </main>

      {nombre > 0 ? (
        <footer className={cn(MARGE, PIED)}>
          <BoutonBorne onClick={onPanier} className="justify-between">
            <span>Voir ma commande</span>
            <span data-testid="total-borne" className="tabular-nums">
              {montant(totalPanier(lignes))}
            </span>
          </BoutonBorne>
        </footer>
      ) : null}

      {compose ? (
        <ComposerProduit
          key={compose.id}
          produit={compose}
          devise={devise}
          libelleAjout="Ajouter à ma commande"
          epure
          onFermer={() => setCompose(null)}
          onAjouter={(ligne) => {
            ajouterAuPanier(panier, ligne);
            setCompose(null);
            ajoute(ligne.nom);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Description entière sur trois lignes au plus : plus elle compte de mots, plus elle s'écrit petit.
 * Au-delà d'une centaine de caractères, la suite se lit en ouvrant le produit.
 */
function DescriptionProduit({ children }: { children: string }) {
  const texte = children
    .trim()
    .replace(/\s+/g, " ")
    .replace(/ ([,.])/g, "$1");
  return (
    <span className="mx-1.5 mt-2 flex flex-1 items-center justify-center self-stretch rounded-2xl bg-surface-relief px-1.5 py-2.5">
      <span
        className={cn(
          "line-clamp-3 text-balance leading-[1.3]",
          texte.length <= 54
            ? "text-base"
            : texte.length <= 64
              ? "text-[0.875rem]"
              : texte.length <= 74
                ? "text-[0.8125rem]"
                : texte.length <= 82
                  ? "text-[0.75rem]"
                  : "text-[0.6875rem]",
        )}
      >
        {texte}
      </span>
    </span>
  );
}

/** Flèche de part et d'autre des rubriques : elle montre qu'il y en a d'autres, et y mène. */
function Fleche({
  libelle,
  children,
  ...props
}: {
  libelle: string;
  children: ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={libelle}
      className="flex size-12 shrink-0 items-center justify-center rounded-full border border-bordure bg-surface transition active:scale-90 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
      {...props}
    >
      {children}
    </button>
  );
}
