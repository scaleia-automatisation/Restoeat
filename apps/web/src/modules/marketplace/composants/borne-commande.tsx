"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { LoaderCircle, Plus, ShoppingBag, X } from "lucide-react";
import { formaterMontantDeuxDecimales, type Devise } from "@restoeat/shared";
import { BIENTOT, Bouton, VoileBientot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { VignetteArticle } from "@/modules/catalogue/composants/vignette-article";
import { ComposerProduit } from "@/modules/commandes/composants/composer-produit";
import { ListeChoix } from "@/modules/commandes/composants/liste-choix";
import type { ProduitCaisse } from "@/modules/commandes/requetes";
import { produitAComposer } from "../actions";
import { ajouterAuPanier, ecrirePanier, nombreArticles, totalPanier, usePanier } from "../panier";

interface ProduitBorne {
  id: string;
  nom: string;
  description: string | null;
  prix: number;
  image: string | null;
  disponible: boolean;
  personnalisable: boolean;
}

interface SectionBorne {
  id: string;
  nom: string;
  image: string | null;
  /** Fermée en ce moment par ses horaires. */
  fermee: boolean;
  produits: ProduitBorne[];
}

/**
 * Commande en plein écran, comme sur une borne de restaurant : rubriques illustrées, grandes
 * vignettes, composition étape par étape, puis récapitulatif avec le total toujours visible.
 */
export function BorneCommande({
  slug,
  surBorne = false,
  nom,
  logo,
  devise,
  emplacement,
  sections,
  essai = false,
}: {
  slug: string;
  /** Borne du restaurant : le client y reste jusqu'à la validation, sans livraison (R17.22). */
  surBorne?: boolean;
  nom: string;
  logo: string | null;
  devise: Devise;
  /** Table ou chevalet du QR code scanné. */
  emplacement: string | null;
  sections: SectionBorne[];
  /** Onglet « Borne » du restaurant : tout se touche comme le client, mais rien n'est commandé. */
  essai?: boolean;
}) {
  // L'essai a son propre panier : celui d'un vrai client sur cet appareil n'est jamais touché.
  const panier = essai ? `${slug}:essai` : slug;
  const premiereRubrique = (sections.find(({ fermee }) => !fermee) ?? sections[0]!).id;
  const [rubrique, setRubrique] = useState(premiereRubrique);
  const [recapitulatif, setRecapitulatif] = useState(false);
  /** Écran d'accueil de la borne, après « Quitter », en attendant le client suivant. */
  const [accueil, setAccueil] = useState(false);
  const [compose, setCompose] = useState<ProduitCaisse | null>(null);
  const [charge, setCharge] = useState<string | null>(null);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [, demarrer] = useTransition();
  const contenu = useRef<HTMLDivElement>(null);
  const lignes = usePanier(panier);
  const montant = (valeur: number) => formaterMontantDeuxDecimales(valeur, devise);
  const nombre = nombreArticles(lignes);
  const section = sections.find((candidate) => candidate.id === rubrique) ?? sections[0]!;
  const images = new Map(
    sections.flatMap((s) => s.produits.map((produit) => [produit.id, produit.image] as const)),
  );

  const ajoute = (produit: string) =>
    setMessage({
      texte: `${produit} ajouté à votre commande. Choisissez un autre produit ou validez.`,
      erreur: false,
    });

  function choisir(produit: ProduitBorne) {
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
    demarrer(async () => {
      const complet = await produitAComposer(slug, produit.id).catch(() => null);
      setCharge(null);
      if (complet?.disponible) setCompose(complet);
      else {
        setMessage({
          texte: `${produit.nom} ne peut pas être ouvert pour le moment. Réessayez.`,
          erreur: true,
        });
      }
    });
  }

  function changerQuantite(cleLocale: string, ecart: number) {
    ecrirePanier(
      panier,
      lignes.flatMap((ligne) => {
        if (ligne.cleLocale !== cleLocale) return [ligne];
        const quantite = Math.min(99, ligne.quantite + ecart);
        return quantite > 0 ? [{ ...ligne, quantite }] : [];
      }),
    );
  }

  function afficher(ouvert: boolean) {
    setRecapitulatif(ouvert);
    setMessage(null);
    contenu.current?.scrollTo({ top: 0 });
  }

  const classesQuitter =
    "inline-flex h-11 items-center gap-2 rounded-xl border border-bordure px-4 text-sm font-semibold hover:bg-surface-relief";
  const quitter = (
    <>
      <X className="size-4" aria-hidden />
      Quitter
    </>
  );
  const classesValider =
    "inline-flex h-14 flex-1 items-center justify-center whitespace-nowrap rounded-xl bg-marque px-3 font-semibold text-sur-marque shadow-sm hover:bg-marque-survol focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus sm:flex-none sm:px-6";

  if (accueil) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-8 bg-fond p-6 text-center text-texte">
        {logo ? <VignetteArticle image={logo} className="size-32 rounded-3xl sm:size-40" /> : null}
        <div>
          <h1 className="break-words text-3xl font-bold sm:text-5xl">{nom}</h1>
          <p className="mt-3 text-lg text-texte-doux sm:text-xl">Bienvenue</p>
        </div>
        <button
          type="button"
          autoFocus
          onClick={() => setAccueil(false)}
          className="inline-flex min-h-20 w-full max-w-md items-center justify-center gap-3 rounded-2xl bg-marque px-6 text-xl font-bold text-sur-marque shadow-lg hover:bg-marque-survol focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus sm:text-2xl"
        >
          <ShoppingBag className="size-7 shrink-0" aria-hidden />
          Commencer ma commande
        </button>
      </main>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-fond text-texte">
      <header className="flex items-center gap-3 border-b border-bordure bg-surface px-4 py-3">
        {logo ? <VignetteArticle image={logo} className="size-12 rounded-xl" /> : null}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold sm:text-2xl">{nom}</h1>
          {emplacement ? <p className="text-sm text-texte-doux">{emplacement}</p> : null}
        </div>
        {essai || surBorne ? (
          <button
            type="button"
            onClick={() => {
              ecrirePanier(panier, []);
              afficher(false);
              setRubrique(premiereRubrique);
              setAccueil(true);
            }}
            className={classesQuitter}
          >
            {quitter}
          </button>
        ) : (
          <Link href={`/restaurants/${slug}`} className={classesQuitter}>
            {quitter}
          </Link>
        )}
      </header>

      {/* Téléphone : rubriques en haut, à faire glisser ; écran large : colonne à gauche. */}
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        {recapitulatif ? null : (
          <nav
            aria-label="Rubriques"
            className="flex shrink-0 gap-2 overflow-auto border-b border-bordure bg-surface p-2 sm:w-40 sm:flex-col sm:border-b-0 sm:border-r lg:w-48"
          >
            {sections.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                aria-pressed={candidate.id === section.id}
                onClick={() => {
                  setRubrique(candidate.id);
                  contenu.current?.scrollTo({ top: 0 });
                }}
                className={cn(
                  "relative flex w-24 shrink-0 flex-col items-center gap-1 rounded-2xl border-2 p-2 text-center text-sm font-semibold leading-tight sm:w-full",
                  "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
                  candidate.id === section.id
                    ? "border-marque bg-marque/5 text-marque"
                    : "border-transparent hover:bg-surface-relief",
                )}
              >
                <VignetteArticle
                  image={candidate.image}
                  className="size-14 rounded-xl sm:size-20"
                />
                <span className="line-clamp-2 break-words">{candidate.nom}</span>
                {candidate.fermee ? <VoileBientot taille="petite" /> : null}
              </button>
            ))}
          </nav>
        )}

        <main ref={contenu} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <p
            role="status"
            className={cn(
              "sticky top-0 z-10 mb-3 rounded-xl px-4 py-2 font-medium shadow-sm empty:hidden",
              message?.erreur ? "bg-danger-doux text-danger" : "bg-succes-doux",
            )}
          >
            {message?.texte}
          </p>
          {recapitulatif ? (
            <section aria-label="Ma commande" className="mx-auto flex max-w-3xl flex-col gap-4">
              <h2 className="text-2xl font-bold">Ma commande</h2>
              {lignes.length === 0 ? (
                <p className="text-texte-doux">Votre commande est vide.</p>
              ) : (
                <ul className="flex flex-col gap-3" aria-label="Récapitulatif de la commande">
                  {lignes.map((ligne) => (
                    <li
                      key={ligne.cleLocale}
                      className="flex flex-wrap items-center gap-3 rounded-2xl border border-bordure bg-surface p-3"
                    >
                      <VignetteArticle
                        image={images.get(ligne.produitId) ?? null}
                        className="size-20 rounded-xl"
                      />
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="break-words text-xl font-bold leading-tight">{ligne.nom}</p>
                        <ListeChoix lignes={ligne.details} className="text-base" />
                        <p className="font-bold">{montant(ligne.prixUnitaire * ligne.quantite)}</p>
                      </div>
                      <div className="ml-auto flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Retirer un ${ligne.nom}`}
                          onClick={() => changerQuantite(ligne.cleLocale, -1)}
                          className="size-12 rounded-xl border border-bordure text-xl font-semibold hover:bg-surface-relief"
                        >
                          −
                        </button>
                        <span className="w-8 text-center text-lg font-bold">{ligne.quantite}</span>
                        <button
                          type="button"
                          aria-label={`Ajouter un ${ligne.nom}`}
                          onClick={() => changerQuantite(ligne.cleLocale, 1)}
                          className="size-12 rounded-xl border border-bordure text-xl font-semibold hover:bg-surface-relief"
                        >
                          +
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <section aria-labelledby="titre-rubrique">
              <h2 id="titre-rubrique" className="mb-4 text-2xl font-bold">
                {section.nom}
              </h2>
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
                {section.produits.map((produit) => {
                  const dansPanier = lignes
                    .filter((ligne) => ligne.produitId === produit.id)
                    .reduce((total, ligne) => total + ligne.quantite, 0);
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
                        onClick={() => choisir(produit)}
                        className={cn(
                          "relative flex h-full w-full flex-col overflow-hidden rounded-2xl border-2 bg-surface text-left shadow-sm transition enabled:active:scale-[0.98]",
                          "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
                          dansPanier > 0 ? "border-marque" : "border-bordure",
                          !produit.disponible && "cursor-not-allowed",
                        )}
                      >
                        <VignetteArticle image={produit.image} className="aspect-[4/3] w-full" />
                        <span className="flex flex-1 flex-col gap-1 p-3">
                          <span className="break-words font-bold leading-tight sm:text-lg">
                            {produit.nom}
                          </span>
                          {produit.description ? (
                            <span className="line-clamp-2 text-sm text-texte-doux">
                              {produit.description}
                            </span>
                          ) : null}
                          <span className="mt-auto flex items-end justify-between gap-2 pt-1">
                            <span>
                              <span className="block whitespace-nowrap text-sm font-bold text-marque sm:text-base">
                                {montant(produit.prix)}
                              </span>
                              <span className="block text-xs text-texte-doux">
                                {produit.personnalisable ? "À composer" : null}
                              </span>
                            </span>
                            <span
                              aria-hidden
                              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-marque text-sur-marque"
                            >
                              {charge === produit.id ? (
                                <LoaderCircle className="size-5 animate-spin" />
                              ) : (
                                <Plus className="size-5" />
                              )}
                            </span>
                          </span>
                        </span>
                        {dansPanier > 0 ? (
                          <span className="absolute right-2 top-2 flex size-9 items-center justify-center rounded-full bg-marque font-bold text-sur-marque">
                            {dansPanier}
                          </span>
                        ) : null}
                        {produit.disponible ? null : <VoileBientot />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </main>
      </div>

      {/* La commande n'apparaît qu'après un premier ajout, puis reste visible pendant qu'on complète. */}
      <footer className="flex flex-wrap items-center gap-3 border-t border-bordure bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {nombre === 0 ? (
          <p className="flex min-h-14 flex-1 items-center text-texte-doux">
            Touchez un produit pour l&apos;ajouter à votre commande.
          </p>
        ) : (
          <p
            className="flex w-full items-baseline justify-between leading-tight sm:block sm:w-auto sm:flex-1"
            aria-live="polite"
          >
            <span className="text-sm text-texte-doux sm:block">
              Total · {nombre} article{nombre > 1 ? "s" : ""}
            </span>
            <span className="text-xl font-bold" data-testid="total-borne">
              {montant(totalPanier(lignes))}
            </span>
          </p>
        )}
        {recapitulatif ? (
          <Bouton
            variante="secondaire"
            taille="grande"
            onClick={() => afficher(false)}
            className="flex-1 px-3 sm:flex-none sm:px-6"
          >
            <Plus className="size-5 shrink-0" aria-hidden />
            Ajouter un produit
          </Bouton>
        ) : nombre > 0 ? (
          <Bouton
            variante="secondaire"
            taille="grande"
            onClick={() => afficher(true)}
            className="flex-1 px-3 sm:flex-none sm:px-6"
          >
            <ShoppingBag className="size-5 shrink-0" aria-hidden />
            Ma commande
          </Bouton>
        ) : null}
        {nombre === 0 ? null : essai ? (
          <button
            type="button"
            onClick={() => {
              afficher(true);
              setMessage({
                texte:
                  "Fin de l'essai : ici, le client choisit son mode de commande et confirme. Aucune commande n'est envoyée.",
                erreur: false,
              });
            }}
            className={classesValider}
          >
            Valider la commande
          </button>
        ) : (
          <Link
            href={`/restaurants/${slug}/panier${surBorne ? "?borne=1" : ""}`}
            className={classesValider}
          >
            Valider la commande
          </Link>
        )}
      </footer>

      {compose ? (
        <ComposerProduit
          key={compose.id}
          produit={compose}
          devise={devise}
          libelleAjout="Ajouter à ma commande"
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
