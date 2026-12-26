"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  ArrowRight,
  Banknote,
  Check,
  ChevronRight,
  CreditCard,
  LoaderCircle,
  Pencil,
  Plus,
  Star,
  Ticket,
  Trash2,
} from "lucide-react";
import {
  formaterMontantDeuxDecimales,
  formatTelephone,
  grouperTelephone,
  type CommandeBorne,
  type Devise,
} from "@restoeat/shared";
import { Bouton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { VignetteArticle } from "@/modules/catalogue/composants/vignette-article";
import { ComposerProduit } from "@/modules/commandes/composants/composer-produit";
import { ListeChoix } from "@/modules/commandes/composants/liste-choix";
import type { ProduitCaisse } from "@/modules/commandes/requetes";
import { produitAComposer } from "@/modules/marketplace/actions";
import { BorneCommande, type SectionBorne } from "@/modules/marketplace/composants/borne-commande";
import {
  ecrirePanier,
  nombreArticles,
  totalPanier,
  usePanier,
  type LignePanier,
} from "@/modules/marketplace/panier";
import {
  ChampCodePromo,
  useCodePromo,
  type VerifierCodePromo,
} from "@/modules/promos/composants/champ-code-promo";
import type { ModeBorne } from "../requetes";
import { CadreBorne, CLASSE_GRAND_BOUTON, EcranBorne } from "./cadre";
import { Inactivite } from "./inactivite";
import { PaveNumerique } from "./pave-numerique";

type Paiement = CommandeBorne["paiement"];
type Etape =
  "accueil" | "identification" | "menu" | "fidelite" | "panier" | "paiement" | "confirmation";

const LIBELLES_MODES: Record<ModeBorne, string> = {
  sur_place: "Sur place",
  emporter: "À emporter",
};
const IMAGES_MODES: Record<ModeBorne, string> = {
  sur_place: "/borne/sur-place.jpg",
  emporter: "/borne/a-emporter.jpg",
};
/** Durée du message « Présentez-vous au comptoir », avant l'accueil du client suivant. */
const CONFIRMATION_S = 10;

export interface ParcoursBorneProps {
  slug: string;
  nom: string;
  logo: string | null;
  couverture: string | null;
  devise: Devise;
  pays: string;
  modes: readonly { mode: ModeBorne; ouvert: boolean }[];
  /** Codes des moyens de paiement acceptés par le restaurant. */
  moyens: string[];
  fidelite: boolean;
  sections: SectionBorne[];
  /** Onglet « Borne » du restaurant : tout se touche comme le client, mais rien n'est commandé. */
  essai: boolean;
  passer: (
    commande: CommandeBorne,
  ) => Promise<{ ok: true; numero: string; ticket: boolean } | { ok: false; message: string }>;
  verifierPromo: VerifierCodePromo;
}

/**
 * Parcours du client à la borne (R17.23), un écran par décision : mode, identification, menu, carte de
 * fidélité, panier, paiement, puis le ticket. Chaque client repart d'un parcours neuf.
 */
export function ParcoursBorne(props: ParcoursBorneProps) {
  const [client, setClient] = useState(0);
  // L'essai a son propre panier, et la borne ne touche pas à celui du menu en ligne.
  const panier = `${props.slug}:${props.essai ? "essai" : "borne"}`;
  const suivant = useCallback(() => {
    ecrirePanier(panier, []);
    setClient((actuel) => actuel + 1);
  }, [panier]);
  return (
    <CadreBorne>
      <ClientBorne key={client} {...props} panier={panier} onFin={suivant} />
    </CadreBorne>
  );
}

/** Écran plein quand la borne ne peut pas servir. */
export function MessageBorne({ titre, texte }: { titre: string; texte: string }) {
  return (
    <CadreBorne>
      <main className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="text-3xl font-extrabold tracking-tight">{titre}</h1>
        <p className="max-w-md text-lg text-texte-doux">{texte}</p>
      </main>
    </CadreBorne>
  );
}

function ClientBorne({
  panier,
  onFin,
  ...props
}: ParcoursBorneProps & { panier: string; onFin: () => void }) {
  const { slug, nom, logo, devise, sections, fidelite, essai } = props;
  const [etape, setEtape] = useState<Etape>("accueil");
  const [mode, setMode] = useState<ModeBorne>("sur_place");
  const [client, setClient] = useState({ telephone: "", email: "" });
  const [carte, setCarte] = useState("");
  const [carteDemandee, setCarteDemandee] = useState(false);
  const [resultat, setResultat] = useState<{ numero: string; ticket: boolean } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [choisi, setChoisi] = useState<Paiement | null>(null);
  const [, demarrer] = useTransition();
  const promo = useCodePromo(props.verifierPromo);
  const lignes = usePanier(panier);
  /** Même identifiant tant que le panier ne change pas : un renvoi ne crée pas une seconde commande. */
  const cle = useRef<string | null>(null);
  const total = totalPanier(lignes) - promo.reduction(totalPanier(lignes));
  const montant = (valeur: number) => formaterMontantDeuxDecimales(valeur, devise);

  function payer(paiement: Paiement) {
    if (choisi) return;
    setErreur(null);
    setChoisi(paiement);
    demarrer(async () => {
      cle.current ??= crypto.randomUUID();
      const reponse = essai
        ? ({ ok: true, numero: mode === "sur_place" ? "S1" : "E1", ticket: true } as const)
        : await props
            .passer({
              cle: cle.current,
              mode,
              paiement,
              client,
              codePromo: promo.code,
              carteFidelite: carte,
              lignes: lignes.map(({ produitId, varianteId, quantite, instructions, options }) => ({
                produitId,
                varianteId,
                quantite,
                instructions,
                options,
              })),
            })
            .catch(() => ({ ok: false as const, message: "Connexion perdue. Réessayez." }));
      setChoisi(null);
      if (reponse.ok) {
        setResultat(reponse);
        setEtape("confirmation");
      } else {
        setErreur(reponse.message);
      }
    });
  }

  const ecran = () => {
    switch (etape) {
      case "accueil":
        return (
          <Accueil
            {...props}
            onChoisir={(choix) => {
              // Le panier d'un client parti pendant une coupure ne revient pas.
              ecrirePanier(panier, []);
              setMode(choix);
              setEtape("identification");
            }}
          />
        );
      case "identification":
        return (
          <Identification
            pays={props.pays}
            initial={client}
            onRetour={() => setEtape("accueil")}
            onSuite={(identite) => {
              setClient(identite);
              setEtape("menu");
            }}
          />
        );
      case "menu":
        return (
          <BorneCommande
            slug={slug}
            panier={panier}
            nom={nom}
            logo={logo}
            devise={devise}
            emplacement={LIBELLES_MODES[mode]}
            sections={sections}
            borne={{
              onQuitter: onFin,
              onPanier: () => setEtape(fidelite && !carteDemandee ? "fidelite" : "panier"),
            }}
          />
        );
      case "fidelite":
        return (
          <CarteFidelite
            initiale={carte}
            onRetour={() => setEtape(carteDemandee ? "panier" : "menu")}
            onSuite={(saisie) => {
              setCarte(saisie);
              setCarteDemandee(true);
              cle.current = null;
              setEtape("panier");
            }}
          />
        );
      case "panier":
        return (
          <Panier
            slug={slug}
            panier={panier}
            devise={devise}
            lignes={lignes}
            images={
              new Map(sections.flatMap((s) => s.produits.map((p) => [p.id, p.image] as const)))
            }
            total={total}
            promo={promo}
            carte={fidelite ? carte : null}
            onCarte={() => setEtape("fidelite")}
            onChange={() => (cle.current = null)}
            onRetour={() => setEtape("menu")}
            onPayer={() => {
              if (!promo.pret()) return;
              setErreur(null);
              setEtape("paiement");
            }}
          />
        );
      case "paiement":
        return (
          <ChoixPaiement
            total={montant(total)}
            moyens={props.moyens}
            choisi={choisi}
            erreur={erreur}
            onRetour={() => setEtape("panier")}
            onPayer={payer}
          />
        );
      case "confirmation":
        return resultat ? <Confirmation {...resultat} essai={essai} onFin={onFin} /> : null;
    }
  };

  return (
    <>
      {ecran()}
      {etape === "accueil" || etape === "confirmation" ? null : <Inactivite onAbandon={onFin} />}
    </>
  );
}

// -----------------------------------------------------------------------------
// 1. Accueil : sur place ou à emporter
// -----------------------------------------------------------------------------
function Accueil({
  nom,
  logo,
  couverture,
  modes,
  onChoisir,
}: Pick<ParcoursBorneProps, "nom" | "logo" | "couverture" | "modes"> & {
  onChoisir: (mode: ModeBorne) => void;
}) {
  return (
    <main className="relative flex h-full flex-col overflow-y-auto">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-[42%] overflow-hidden rounded-b-[3rem] bg-marque"
      >
        {couverture ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase */}
            <img src={couverture} alt="" className="size-full object-cover" />
            <div className="absolute inset-0 bg-black/60" />
          </>
        ) : null}
      </div>
      <div className="relative flex flex-1 flex-col items-center gap-8 px-5 pb-8 pt-[max(8cqw,2rem)] @min-[40rem]:gap-12 @min-[40rem]:px-10 @min-[40rem]:pb-12">
        <div
          className={cn(
            "flex flex-col items-center text-center",
            couverture ? "text-white" : "text-sur-marque",
          )}
        >
          <VignetteArticle
            image={logo}
            className="size-28 rounded-[2rem] shadow-xl ring-4 ring-surface @min-[40rem]:size-44"
          />
          <h1 className="mt-6 text-5xl font-extrabold tracking-tight @min-[40rem]:text-7xl">
            Bienvenue
          </h1>
          <p className="mt-2 break-words text-xl font-medium @min-[40rem]:text-3xl">{nom}</p>
        </div>
        <div
          role="group"
          aria-label="Où mangez-vous ?"
          className={cn(
            "grid min-h-64 w-full flex-1 gap-4 @min-[40rem]:gap-6",
            modes.length > 1 && "grid-cols-2",
          )}
        >
          {modes.map(({ mode, ouvert }) => (
            <button
              key={mode}
              type="button"
              disabled={!ouvert}
              aria-label={ouvert ? LIBELLES_MODES[mode] : `${LIBELLES_MODES[mode]} : fermé`}
              onClick={() => onChoisir(mode)}
              className="group relative overflow-hidden rounded-[2rem] bg-surface-relief text-left shadow-lg transition enabled:active:scale-[0.97] disabled:grayscale focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-focus"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- fichier de l'application */}
              <img
                src={IMAGES_MODES[mode]}
                alt=""
                className="absolute inset-0 size-full object-cover"
              />
              <span
                aria-hidden
                className="absolute inset-0 bg-linear-to-t from-black/85 via-black/20 to-transparent"
              />
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 p-4 text-white @min-[40rem]:p-8">
                <span className="whitespace-nowrap text-lg font-extrabold leading-tight @min-[30rem]:text-2xl @min-[40rem]:text-4xl">
                  {LIBELLES_MODES[mode]}
                </span>
                {ouvert ? (
                  <span
                    aria-hidden
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-marque text-sur-marque @min-[40rem]:size-16"
                  >
                    <ArrowRight className="size-6 @min-[40rem]:size-8" />
                  </span>
                ) : (
                  <span className="rounded-full bg-black/60 px-4 py-1.5 font-semibold">Fermé</span>
                )}
              </span>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}

// -----------------------------------------------------------------------------
// 2. Identification facultative : téléphone ou e-mail
// -----------------------------------------------------------------------------
const CLASSE_SAISIE =
  "h-20 w-full min-w-0 rounded-2xl border-2 border-bordure bg-surface px-5 text-2xl font-semibold tabular-nums placeholder:font-normal placeholder:text-texte-doux/60 focus:border-marque focus:outline-none focus:ring-4 focus:ring-focus @min-[40rem]:h-24 @min-[40rem]:text-4xl";

function Identification({
  pays,
  initial,
  onRetour,
  onSuite,
}: {
  pays: string;
  initial: { telephone: string; email: string };
  onRetour: () => void;
  onSuite: (client: { telephone: string; email: string }) => void;
}) {
  const format = formatTelephone(pays);
  const [moyen, setMoyen] = useState<"telephone" | "email">(initial.email ? "email" : "telephone");
  const [telephone, setTelephone] = useState(initial.telephone);
  const [email, setEmail] = useState(initial.email);
  const [erreur, setErreur] = useState<string | null>(null);
  const saisir = (valeur: string) => {
    setErreur(null);
    setTelephone(valeur.replace(/\D/g, "").slice(0, format.maximum));
  };

  function continuer() {
    if (moyen === "email") {
      const adresse = email.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adresse)) {
        setErreur("Vérifiez votre adresse e-mail.");
        return;
      }
      onSuite({ telephone: "", email: adresse });
      return;
    }
    if (telephone.length < format.minimum) {
      setErreur(
        format.minimum === format.maximum
          ? `Le numéro a ${format.minimum} chiffres.`
          : "Ce numéro est trop court.",
      );
      return;
    }
    onSuite({ telephone, email: "" });
  }

  return (
    <EcranBorne
      titre="Identifiez-vous"
      sousTitre="Avec votre téléphone ou votre e-mail."
      onRetour={onRetour}
      centre
      pied={
        <div className="flex flex-col items-center gap-2">
          <Bouton className={CLASSE_GRAND_BOUTON} onClick={continuer}>
            Continuer
            <ArrowRight className="size-6" aria-hidden />
          </Bouton>
          <button
            type="button"
            onClick={() => onSuite({ telephone: "", email: "" })}
            className="min-h-12 rounded-xl px-4 text-base text-texte-doux underline underline-offset-4 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus @min-[40rem]:text-xl"
          >
            Ne pas s&apos;identifier
          </button>
        </div>
      }
    >
      <form
        noValidate
        aria-label="Identification"
        className="flex flex-col gap-5"
        onSubmit={(evenement) => {
          evenement.preventDefault();
          continuer();
        }}
      >
        <div
          role="group"
          aria-label="Moyen d'identification"
          className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-relief p-1.5"
        >
          {(["telephone", "email"] as const).map((choix) => (
            <button
              key={choix}
              type="button"
              aria-pressed={moyen === choix}
              onClick={() => {
                setMoyen(choix);
                setErreur(null);
              }}
              className={cn(
                "h-14 rounded-xl text-lg font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus @min-[40rem]:h-16 @min-[40rem]:text-xl",
                moyen === choix ? "bg-surface shadow-sm" : "text-texte-doux",
              )}
            >
              {choix === "telephone" ? "Téléphone" : "E-mail"}
            </button>
          ))}
        </div>
        {moyen === "telephone" ? (
          <>
            <div className="flex items-center gap-3">
              <span className="text-2xl font-semibold text-texte-doux @min-[40rem]:text-4xl">
                {format.indicatif}
              </span>
              <input
                aria-label="Numéro de téléphone"
                aria-invalid={erreur ? true : undefined}
                type="tel"
                // Le pavé remplace le clavier de l'appareil.
                inputMode="none"
                autoComplete="off"
                placeholder={
                  format.minimum === format.maximum
                    ? grouperTelephone("772542425000".slice(0, format.maximum))
                    : undefined
                }
                value={grouperTelephone(telephone, format.maximum)}
                onChange={(evenement) => saisir(evenement.target.value)}
                className={CLASSE_SAISIE}
              />
            </div>
            <MessageErreur>{erreur}</MessageErreur>
            <PaveNumerique
              onChiffre={(chiffre) => saisir(telephone + chiffre)}
              onEffacer={() => saisir(telephone.slice(0, -1))}
            />
          </>
        ) : (
          <>
            <input
              aria-label="Adresse e-mail"
              aria-invalid={erreur ? true : undefined}
              type="email"
              autoComplete="off"
              autoCapitalize="none"
              autoFocus
              maxLength={254}
              placeholder="nom@exemple.com"
              value={email}
              onChange={(evenement) => {
                setErreur(null);
                setEmail(evenement.target.value);
              }}
              className={CLASSE_SAISIE}
            />
            <MessageErreur>{erreur}</MessageErreur>
          </>
        )}
      </form>
    </EcranBorne>
  );
}

function MessageErreur({ children }: { children: string | null }) {
  return children ? (
    <p
      role="alert"
      className="rounded-2xl bg-danger-doux px-5 py-3 text-lg font-medium text-danger @min-[40rem]:text-xl"
    >
      {children}
    </p>
  ) : null;
}

// -----------------------------------------------------------------------------
// 3. Carte de fidélité, si le restaurant l'active
// -----------------------------------------------------------------------------
function CarteFidelite({
  initiale,
  onRetour,
  onSuite,
}: {
  initiale: string;
  onRetour: () => void;
  onSuite: (carte: string) => void;
}) {
  const [saisie, setSaisie] = useState(initiale);
  const [erreur, setErreur] = useState<string | null>(null);
  const changer = (valeur: string) => {
    setErreur(null);
    setSaisie(
      valeur
        .toUpperCase()
        .replace(/[^A-Z0-9 -]/g, "")
        .slice(0, 30),
    );
  };
  const valider = () => {
    const carte = saisie.trim();
    if (/^[A-Z0-9][A-Z0-9 -]{2,29}$/.test(carte)) onSuite(carte);
    else setErreur("Vérifiez le numéro de votre carte.");
  };
  return (
    <EcranBorne
      titre="Carte de fidélité"
      sousTitre="Saisissez son numéro pour gagner vos points."
      onRetour={onRetour}
      centre
      pied={
        <div className="flex flex-col items-center gap-2">
          <Bouton className={CLASSE_GRAND_BOUTON} onClick={valider}>
            Valider ma carte
            <ArrowRight className="size-6" aria-hidden />
          </Bouton>
          <button
            type="button"
            onClick={() => onSuite("")}
            className="min-h-12 rounded-xl px-4 text-base text-texte-doux underline underline-offset-4 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus @min-[40rem]:text-xl"
          >
            Continuer sans carte
          </button>
        </div>
      }
    >
      <form
        noValidate
        aria-label="Carte de fidélité"
        className="flex flex-col gap-5"
        onSubmit={(evenement) => {
          evenement.preventDefault();
          valider();
        }}
      >
        <input
          aria-label="Numéro de carte"
          aria-invalid={erreur ? true : undefined}
          autoComplete="off"
          placeholder="Numéro de carte"
          value={saisie}
          onChange={(evenement) => changer(evenement.target.value)}
          className={cn(CLASSE_SAISIE, "text-center")}
        />
        <MessageErreur>{erreur}</MessageErreur>
        <PaveNumerique
          onChiffre={(chiffre) => changer(saisie + chiffre)}
          onEffacer={() => changer(saisie.slice(0, -1))}
        />
      </form>
    </EcranBorne>
  );
}

// -----------------------------------------------------------------------------
// 4. Panier : modifier, enlever, ajouter, puis payer
// -----------------------------------------------------------------------------
const CLASSE_ACTION =
  "flex size-12 shrink-0 items-center justify-center rounded-full bg-surface-relief text-xl font-semibold transition active:scale-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus @min-[40rem]:size-14";

function Panier({
  slug,
  panier,
  devise,
  lignes,
  images,
  total,
  promo,
  carte,
  onCarte,
  onChange,
  onRetour,
  onPayer,
}: {
  slug: string;
  panier: string;
  devise: Devise;
  lignes: LignePanier[];
  images: Map<string, string | null>;
  total: number;
  promo: ReturnType<typeof useCodePromo>;
  /** Carte saisie ; « » : aucune ; `null` : fidélité désactivée. */
  carte: string | null;
  onCarte: () => void;
  onChange: () => void;
  onRetour: () => void;
  onPayer: () => void;
}) {
  const [modifiee, setModifiee] = useState<{ ligne: LignePanier; produit: ProduitCaisse } | null>(
    null,
  );
  const [charge, setCharge] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const montant = (valeur: number) => formaterMontantDeuxDecimales(valeur, devise);
  const nombre = nombreArticles(lignes);
  const sousTotal = totalPanier(lignes);

  function ecrire(nouvelles: LignePanier[]) {
    setErreur(null);
    onChange();
    ecrirePanier(panier, nouvelles);
  }
  function changerQuantite({ cleLocale, quantite }: LignePanier, ecart: number) {
    const nouvelle = Math.min(99, quantite + ecart);
    ecrire(
      nouvelle > 0
        ? lignes.map((l) => (l.cleLocale === cleLocale ? { ...l, quantite: nouvelle } : l))
        : lignes.filter((l) => l.cleLocale !== cleLocale),
    );
  }
  async function modifier(ligne: LignePanier) {
    setErreur(null);
    setCharge(ligne.cleLocale);
    const produit = await produitAComposer(slug, ligne.produitId).catch(() => null);
    setCharge(null);
    if (produit?.disponible) setModifiee({ ligne, produit });
    else setErreur(`${ligne.nom} ne peut pas être modifié pour le moment.`);
  }

  return (
    <EcranBorne
      titre="Ma commande"
      sousTitre={nombre > 0 ? `${nombre} article${nombre > 1 ? "s" : ""}` : "Elle est vide."}
      onRetour={onRetour}
      pied={
        <div className="flex flex-col gap-4">
          {sousTotal > total ? (
            <p className="flex justify-between text-lg font-medium text-succes">
              <span>Réduction</span>
              <span>− {montant(sousTotal - total)}</span>
            </p>
          ) : null}
          <p className="flex items-baseline justify-between" aria-live="polite">
            <span className="text-xl font-medium @min-[40rem]:text-2xl">Total</span>
            <span
              className="text-3xl font-extrabold tabular-nums @min-[40rem]:text-5xl"
              data-testid="total-borne"
            >
              {montant(total)}
            </span>
          </p>
          <Bouton className={CLASSE_GRAND_BOUTON} disabled={nombre === 0} onClick={onPayer}>
            Payer la commande
            <ArrowRight className="size-6" aria-hidden />
          </Bouton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <MessageErreur>{erreur}</MessageErreur>
        <ul className="flex flex-col gap-4 empty:hidden" aria-label="Récapitulatif de la commande">
          {lignes.map((ligne) => (
            <li
              key={ligne.cleLocale}
              className="rounded-3xl bg-surface p-4 shadow-sm ring-1 ring-bordure @min-[40rem]:p-6"
            >
              <div className="flex gap-4">
                <VignetteArticle
                  image={images.get(ligne.produitId) ?? null}
                  className="size-20 rounded-2xl @min-[40rem]:size-28"
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-xl font-bold leading-tight @min-[40rem]:text-2xl">
                    {ligne.nom}
                  </p>
                  <ListeChoix lignes={ligne.details} className="text-base" />
                  <p className="mt-1 text-lg font-bold text-marque @min-[40rem]:text-xl">
                    {montant(ligne.prixUnitaire * ligne.quantite)}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Enlever ${ligne.nom}`}
                  onClick={() => ecrire(lignes.filter((l) => l !== ligne))}
                  className={cn(CLASSE_ACTION, "text-danger")}
                >
                  <Trash2 className="size-5" aria-hidden />
                </button>
                {ligne.options.length > 0 || ligne.varianteId ? (
                  <button
                    type="button"
                    aria-label={`Modifier ${ligne.nom}`}
                    disabled={charge !== null}
                    onClick={() => void modifier(ligne)}
                    className={cn(CLASSE_ACTION, "w-auto gap-2 px-4 text-base @min-[40rem]:w-auto")}
                  >
                    {charge === ligne.cleLocale ? (
                      <LoaderCircle className="size-5 animate-spin" aria-hidden />
                    ) : (
                      <Pencil className="hidden size-5 @min-[28rem]:block" aria-hidden />
                    )}
                    Modifier
                  </button>
                ) : null}
                <span className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Retirer un ${ligne.nom}`}
                    onClick={() => changerQuantite(ligne, -1)}
                    className={CLASSE_ACTION}
                  >
                    −
                  </button>
                  <span
                    className="w-8 text-center @min-[28rem]:w-10 text-xl font-bold tabular-nums"
                    aria-label={`Quantité de ${ligne.nom}`}
                  >
                    {ligne.quantite}
                  </span>
                  <button
                    type="button"
                    aria-label={`Ajouter un ${ligne.nom}`}
                    onClick={() => changerQuantite(ligne, 1)}
                    className={cn(CLASSE_ACTION, "bg-marque text-sur-marque")}
                  >
                    +
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onRetour}
          className="flex min-h-16 items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-bordure text-lg font-semibold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
        >
          <Plus className="size-6 text-marque" aria-hidden />
          Ajouter un produit
        </button>
        {carte !== null ? (
          <button
            type="button"
            onClick={onCarte}
            className="flex min-h-16 items-center gap-3 rounded-3xl bg-surface px-5 text-left text-lg shadow-sm ring-1 ring-bordure focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
          >
            <Star className="size-6 shrink-0 text-marque" aria-hidden />
            <span className="min-w-0 flex-1 break-words font-semibold">
              {carte ? `Carte ${carte}` : "Ajouter ma carte de fidélité"}
            </span>
            <ChevronRight className="size-6 shrink-0 text-texte-doux" aria-hidden />
          </button>
        ) : null}
        <ChampCodePromo promo={promo} onChange={onChange} />
      </div>
      {modifiee ? (
        <ComposerProduit
          key={modifiee.ligne.cleLocale}
          produit={modifiee.produit}
          devise={devise}
          initiale={modifiee.ligne}
          libelleAjout="Enregistrer"
          onFermer={() => setModifiee(null)}
          onAjouter={(nouvelle) => {
            const { cleLocale } = modifiee.ligne;
            ecrire(lignes.map((l) => (l.cleLocale === cleLocale ? { ...nouvelle, cleLocale } : l)));
            setModifiee(null);
          }}
        />
      ) : null}
    </EcranBorne>
  );
}

// -----------------------------------------------------------------------------
// 5. Paiement : un geste, et le ticket sort
// -----------------------------------------------------------------------------
/** « Espèces, ticket resto ou mobile money », selon ce que le restaurant accepte. */
function moyensComptoir(moyens: string[]): string {
  const noms = [
    moyens.includes("especes") && "espèces",
    moyens.includes("ticket_restaurant") && "ticket resto",
    (moyens.includes("wave") || moyens.includes("orange_money")) && "mobile money",
  ].filter((nom) => typeof nom === "string");
  const phrase = noms.length > 1 ? `${noms.slice(0, -1).join(", ")} ou ${noms.at(-1)}` : noms[0];
  return phrase ? phrase[0]!.toUpperCase() + phrase.slice(1) : "Tous les moyens acceptés";
}

function ChoixPaiement({
  total,
  moyens,
  choisi,
  erreur,
  onRetour,
  onPayer,
}: {
  total: string;
  moyens: string[];
  choisi: Paiement | null;
  erreur: string | null;
  onRetour: () => void;
  onPayer: (paiement: Paiement) => void;
}) {
  const choix = [
    { paiement: "comptoir", titre: "Au comptoir", detail: moyensComptoir(moyens), Icone: Banknote },
    ...(moyens.includes("carte_bancaire")
      ? [
          {
            paiement: "carte",
            titre: "Carte bancaire",
            detail: "Au comptoir, avec votre ticket",
            Icone: CreditCard,
          } as const,
        ]
      : []),
  ] as const;
  return (
    <EcranBorne
      titre="Comment payez-vous ?"
      sousTitre={`Total : ${total}`}
      onRetour={() => {
        if (!choisi) onRetour();
      }}
      centre
    >
      <div className="flex flex-col gap-5">
        <MessageErreur>{erreur}</MessageErreur>
        {choix.map(({ paiement, titre, detail, Icone }) => (
          <button
            key={paiement}
            type="button"
            disabled={choisi !== null}
            aria-busy={choisi === paiement || undefined}
            onClick={() => onPayer(paiement)}
            className="flex min-h-40 items-center gap-5 rounded-[2rem] bg-surface p-6 text-left shadow-lg ring-1 ring-bordure transition active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-focus @min-[40rem]:min-h-56 @min-[40rem]:gap-8 @min-[40rem]:p-10"
          >
            <span
              aria-hidden
              className="flex size-20 shrink-0 items-center justify-center rounded-3xl bg-marque text-sur-marque @min-[40rem]:size-28"
            >
              {choisi === paiement ? (
                <LoaderCircle className="size-10 animate-spin" />
              ) : (
                <Icone className="size-10 @min-[40rem]:size-14" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-2xl font-extrabold @min-[40rem]:text-4xl">{titre}</span>
              <span className="mt-1 block text-lg text-texte-doux @min-[40rem]:text-2xl">
                {detail}
              </span>
            </span>
          </button>
        ))}
      </div>
    </EcranBorne>
  );
}

// -----------------------------------------------------------------------------
// 6. Le ticket est sorti : direction le comptoir
// -----------------------------------------------------------------------------
function Confirmation({
  numero,
  ticket,
  essai,
  onFin,
}: {
  numero: string;
  ticket: boolean;
  essai: boolean;
  onFin: () => void;
}) {
  const [parti, setParti] = useState(false);
  useEffect(() => {
    // La barre part de pleine à vide : elle a besoin d'une première image.
    const image = window.requestAnimationFrame(() => setParti(true));
    const minuterie = window.setTimeout(onFin, CONFIRMATION_S * 1000);
    return () => {
      window.cancelAnimationFrame(image);
      window.clearTimeout(minuterie);
    };
  }, [onFin]);
  return (
    <main className="flex h-full flex-col items-center justify-center gap-8 p-8 text-center @min-[40rem]:gap-12">
      <span className="flex size-24 items-center justify-center rounded-full bg-succes text-white @min-[40rem]:size-36">
        <Check className="size-14 @min-[40rem]:size-20" strokeWidth={3} aria-hidden />
      </span>
      <div role="status" className="flex flex-col items-center gap-6">
        <h1 className="text-3xl font-extrabold tracking-tight @min-[40rem]:text-5xl">
          {ticket ? "Prenez votre ticket" : "Retenez votre numéro"}
        </h1>
        <p
          data-testid="numero-borne"
          className="flex items-center gap-4 rounded-[2rem] bg-surface px-10 py-6 text-7xl font-extrabold tabular-nums shadow-lg ring-1 ring-bordure @min-[40rem]:text-9xl"
        >
          <Ticket className="size-12 text-marque @min-[40rem]:size-20" aria-hidden />
          {numero}
        </p>
        <p className="text-2xl font-semibold @min-[40rem]:text-4xl">
          Présentez-vous au comptoir pour payer.
        </p>
        {essai ? (
          <p className="rounded-2xl bg-alerte-doux px-5 py-3 text-lg">
            Essai : aucune commande n&apos;est envoyée.
          </p>
        ) : null}
      </div>
      <div
        aria-hidden
        className="h-2 w-full max-w-md overflow-hidden rounded-full bg-surface-relief"
      >
        <div
          className="h-full origin-left bg-marque transition-transform ease-linear"
          style={{
            transform: parti ? "scaleX(0)" : "scaleX(1)",
            transitionDuration: `${CONFIRMATION_S}s`,
          }}
        />
      </div>
      <Bouton variante="secondaire" taille="grande" className="rounded-2xl" onClick={onFin}>
        Terminer
      </Bouton>
    </main>
  );
}
