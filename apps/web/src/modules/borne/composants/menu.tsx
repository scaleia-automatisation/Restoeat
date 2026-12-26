"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, LoaderCircle, Plus, X } from "lucide-react";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { VoileBientot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useTextes } from "@/lib/langues/contexte";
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
import { BoutonBorne, BoutonHaut, MARGE } from "./cadre";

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
  const t = useTextes();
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
  // « Autres » vient de l'application : ce n'est pas un nom choisi par le restaurant.
  const nomDe = ({ id, nom }: Pick<SectionBorne, "id" | "nom">) =>
    id === "autres" ? t.autres : nom;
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

  const ajoute = (nom: string) => setMessage({ texte: t.ajoute(nom), erreur: false });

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
        texte: t.produitNonOuvert(produit.nom),
        erreur: true,
      });
  }

  return (
    <div className="flex h-full flex-col">
      <header className={cn(MARGE, "flex items-center justify-between gap-4 pt-7")}>
        <BoutonHaut onClick={onQuitter}>
          <X className="size-5" aria-hidden />
          {t.quitter}
        </BoutonHaut>
        <p className="text-lg text-texte-doux">{mode}</p>
      </header>

      {sections.length > 1 ? (
        <div className="mt-6 flex items-center gap-1 px-3">
          <Fleche
            libelle={t.rubriquePrecedente}
            disabled={rang === 0}
            onClick={() => ouvrir(sections[rang - 1]!.id)}
          >
            <ChevronLeft className="size-7" aria-hidden />
          </Fleche>
          <nav
            ref={onglets}
            aria-label={t.rubriques}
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
                  id === section.id ? "bg-surface-relief font-semibold" : "text-texte-doux",
                )}
              >
                <VignetteArticle
                  image={image}
                  className={cn("size-14 rounded-2xl", fermee && "opacity-50")}
                />
                <span className="line-clamp-2 w-full break-words">{nomDe({ id, nom })}</span>
                {fermee ? <span className="text-sm font-normal">{t.bientot}</span> : null}
              </button>
            ))}
          </nav>
          <Fleche
            libelle={t.rubriqueSuivante}
            disabled={rang === sections.length - 1}
            onClick={() => ouvrir(sections[rang + 1]!.id)}
          >
            <ChevronRight className="size-7" aria-hidden />
          </Fleche>
        </div>
      ) : null}

      <main ref={contenu} className={cn(MARGE, "min-h-0 flex-1 overflow-y-auto pb-8 pt-8")}>
        <h1 className="text-4xl font-bold tracking-tight">{nomDe(section)}</h1>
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
        <ul className="mt-7 grid grid-cols-2 gap-x-5 gap-y-8">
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
                      ? `${produit.nom} : ${t.bientot}`
                      : produit.personnalisable
                        ? t.composer(produit.nom)
                        : t.ajouterProduit(produit.nom)
                  }
                  onClick={() => void choisir(produit)}
                  className="flex h-full w-full flex-col rounded-[1.75rem] text-center transition enabled:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-surface"
                >
                  <span className="relative block w-full overflow-hidden rounded-[1.75rem]">
                    <VignetteArticle image={produit.image} className="aspect-[4/3] w-full" />
                    {produit.disponible ? (
                      <span
                        aria-hidden
                        className={cn(
                          "absolute bottom-2.5 right-2.5 flex size-11 items-center justify-center rounded-full text-xl font-bold tabular-nums",
                          dansPanier > 0 ? "bg-texte text-surface" : "bg-marque text-sur-marque",
                        )}
                      >
                        {charge === produit.id ? (
                          <LoaderCircle className="size-6 animate-spin" />
                        ) : dansPanier > 0 ? (
                          dansPanier
                        ) : (
                          <Plus className="size-6" strokeWidth={2.5} />
                        )}
                      </span>
                    ) : (
                      <VoileBientot />
                    )}
                  </span>
                  <span
                    className={cn(
                      "mt-3 block w-full truncate font-bold tracking-tight",
                      // Un nom long se réduit un peu avant d'être coupé : il tient sur une ligne.
                      produit.nom.length > 15 ? "text-lg" : "text-[1.625rem] leading-7",
                    )}
                  >
                    {produit.nom}
                  </span>
                  {produit.description ? (
                    <span className="mt-2 flex w-full flex-1 items-center justify-center rounded-2xl bg-surface-relief px-3 py-2.5">
                      <span className="line-clamp-2 text-base leading-snug">
                        {produit.description}
                      </span>
                    </span>
                  ) : null}
                  <span className="mt-auto block w-full pt-2.5 text-xl font-semibold tabular-nums text-marque">
                    {montant(produit.prix)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </main>

      {nombre > 0 ? (
        <footer className={cn(MARGE, "pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))]")}>
          <BoutonBorne onClick={onPanier} className="justify-between">
            <span>{t.voirCommande}</span>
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
          libelleAjout={t.ajouterACommande}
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
      className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface-relief transition active:scale-90 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
      {...props}
    >
      {children}
    </button>
  );
}
