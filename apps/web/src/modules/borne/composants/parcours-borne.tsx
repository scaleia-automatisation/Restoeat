"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  ArrowRight,
  Banknote,
  Check,
  ChevronRight,
  CreditCard,
  LoaderCircle,
  Plus,
} from "lucide-react";
import {
  formaterMontant,
  formatTelephone,
  grouperTelephone,
  type CommandeBorne,
  type Devise,
} from "@restoeat/shared";
import { cn } from "@/lib/cn";
import { VignetteArticle } from "@/modules/catalogue/composants/vignette-article";
import { ComposerProduit } from "@/modules/commandes/composants/composer-produit";
import { enPhrase, ListeChoix } from "@/modules/commandes/composants/liste-choix";
import type { ProduitCaisse } from "@/modules/commandes/requetes";
import { produitAComposer } from "@/modules/marketplace/actions";
import type { SectionBorne } from "@/modules/marketplace/composants/borne-commande";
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
import { BoutonBorne, CadreBorne, CARTE, EcranBorne, LienBorne, MARGE } from "./cadre";
import { Inactivite } from "./inactivite";
import { MenuBorne } from "./menu";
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
        <h1 className="text-4xl font-black tracking-tight">{titre}</h1>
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
  const { slug, devise, sections, fidelite, essai } = props;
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
  const montant = (valeur: number) => formaterMontant(valeur, devise);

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
          <MenuBorne
            slug={slug}
            panier={panier}
            devise={devise}
            mode={LIBELLES_MODES[mode]}
            sections={sections}
            onQuitter={onFin}
            onPanier={() => setEtape(fidelite && !carteDemandee ? "fidelite" : "panier")}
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
  modes,
  onChoisir,
}: Pick<ParcoursBorneProps, "nom" | "logo" | "modes"> & {
  onChoisir: (mode: ModeBorne) => void;
}) {
  return (
    <main
      className={cn(MARGE, "flex h-full flex-col overflow-y-auto bg-marque py-12 text-sur-marque")}
    >
      <div className="my-auto flex flex-col items-center gap-14">
        <div className="flex flex-col items-center text-center">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase
            <img
              src={logo}
              alt={nom}
              className="size-28 rounded-[1.75rem] bg-surface object-cover ring-4 ring-sur-marque"
            />
          ) : (
            <p className="break-words text-2xl font-bold">{nom}</p>
          )}
          <h1 className="mt-10 text-7xl font-black tracking-tight">Bienvenue</h1>
          <p className="mt-4 text-2xl font-semibold">Où souhaitez-vous manger ?</p>
        </div>
        <div
          role="group"
          aria-label="Où souhaitez-vous manger ?"
          className={cn("grid w-full gap-5", modes.length > 1 ? "grid-cols-2" : "max-w-xs")}
        >
          {modes.map(({ mode, ouvert }) => (
            <button
              key={mode}
              type="button"
              disabled={!ouvert}
              onClick={() => onChoisir(mode)}
              className="overflow-hidden rounded-[2rem] bg-surface text-center text-texte shadow-[0_1.5rem_2.5rem_-1rem_rgb(80_0_0/0.45)] transition enabled:active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- fichier de l'application */}
              <img
                src={IMAGES_MODES[mode]}
                alt=""
                className={cn(
                  "aspect-square w-full object-cover",
                  !ouvert && "opacity-40 grayscale",
                )}
              />
              <span className="block whitespace-nowrap py-6 text-[1.75rem] font-black tracking-tight">
                {LIBELLES_MODES[mode]}
                {ouvert ? null : (
                  <span className="block text-lg font-normal text-texte-doux">Fermé</span>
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
  "h-20 w-full min-w-0 rounded-3xl border-2 border-bordure bg-surface px-6 text-center text-3xl font-bold tabular-nums placeholder:font-normal placeholder:text-texte-doux/50 focus:border-texte focus:outline-none";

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
      onRetour={onRetour}
      centre
      pied={
        <div className="flex flex-col items-center gap-2">
          <BoutonBorne onClick={continuer}>
            Continuer
            <ArrowRight className="size-6" aria-hidden />
          </BoutonBorne>
          <LienBorne onClick={() => onSuite({ telephone: "", email: "" })}>
            Ne pas s&apos;identifier
          </LienBorne>
        </div>
      }
    >
      <form
        noValidate
        aria-label="Identification"
        className="flex flex-col gap-6"
        onSubmit={(evenement) => {
          evenement.preventDefault();
          continuer();
        }}
      >
        <div
          role="group"
          aria-label="Moyen d'identification"
          className="grid grid-cols-2 rounded-full border border-bordure bg-surface p-1.5"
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
                "h-14 rounded-full text-lg font-bold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
                moyen === choix ? "bg-texte text-surface" : "text-texte-doux",
              )}
            >
              {choix === "telephone" ? "Téléphone" : "E-mail"}
            </button>
          ))}
        </div>
        {moyen === "telephone" ? (
          <>
            <div className="flex h-20 items-center gap-4 rounded-3xl border-2 border-bordure bg-surface px-6 text-3xl tabular-nums focus-within:border-texte">
              <span className="text-texte-doux">{format.indicatif}</span>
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
                className="min-w-0 flex-1 bg-transparent font-semibold placeholder:font-normal placeholder:text-texte-doux/50 focus:outline-none"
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
      className="rounded-3xl bg-danger-doux px-6 py-4 text-lg font-medium text-danger"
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
      onRetour={onRetour}
      centre
      pied={
        <div className="flex flex-col items-center gap-2">
          <BoutonBorne onClick={valider}>
            Valider ma carte
            <ArrowRight className="size-6" aria-hidden />
          </BoutonBorne>
          <LienBorne onClick={() => onSuite("")}>Continuer sans carte</LienBorne>
        </div>
      }
    >
      <form
        noValidate
        aria-label="Carte de fidélité"
        className="flex flex-col gap-6"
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
          className={CLASSE_SAISIE}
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
const CLASSE_PAS =
  "flex size-12 items-center justify-center rounded-full bg-surface text-2xl font-medium transition active:scale-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus";
const CLASSE_LIGNE =
  "flex min-h-[4.5rem] w-full items-center gap-4 px-6 text-left text-lg font-bold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-focus";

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
  const [avecCode, setAvecCode] = useState(promo.saisie !== "");
  const [erreur, setErreur] = useState<string | null>(null);
  const montant = (valeur: number) => formaterMontant(valeur, devise);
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
      onRetour={onRetour}
      pied={
        nombre > 0 ? (
          <div className="flex flex-col gap-5">
            <div>
              {sousTotal > total ? (
                <p className="mb-2 flex justify-between text-lg font-medium text-succes">
                  <span>Réduction</span>
                  <span className="tabular-nums">− {montant(sousTotal - total)}</span>
                </p>
              ) : null}
              <p className="flex items-baseline justify-between" aria-live="polite">
                <span className="text-xl text-texte-doux">Total</span>
                <span className="text-4xl font-black tabular-nums" data-testid="total-borne">
                  {montant(total)}
                </span>
              </p>
            </div>
            <BoutonBorne onClick={onPayer}>
              Payer la commande
              <ArrowRight className="size-6" aria-hidden />
            </BoutonBorne>
          </div>
        ) : (
          <BoutonBorne onClick={onRetour}>Choisir un produit</BoutonBorne>
        )
      }
    >
      <MessageErreur>{erreur}</MessageErreur>
      {nombre === 0 ? (
        <p className="text-xl text-texte-doux">Votre commande est vide.</p>
      ) : (
        <>
          <ul className="flex flex-col gap-4" aria-label="Récapitulatif de la commande">
            {lignes.map((ligne) => (
              <li key={ligne.cleLocale} className={cn(CARTE, "p-5")}>
                <div className="flex gap-5">
                  <VignetteArticle
                    image={images.get(ligne.produitId) ?? null}
                    className="size-24 rounded-3xl"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-2xl font-extrabold leading-tight tracking-tight">
                      {ligne.nom}
                    </p>
                    <ListeChoix
                      lignes={ligne.details.length > 0 ? [enPhrase(ligne.details)] : []}
                      className="mt-1 text-base"
                    />
                    <p className="mt-2 text-xl font-extrabold tabular-nums text-marque">
                      {montant(ligne.prixUnitaire * ligne.quantite)}
                    </p>
                  </div>
                </div>
                <div className="mt-5 flex items-center justify-between gap-2">
                  <div className="flex items-center rounded-full bg-surface-relief p-1">
                    <button
                      type="button"
                      aria-label={`Retirer un ${ligne.nom}`}
                      onClick={() => changerQuantite(ligne, -1)}
                      className={CLASSE_PAS}
                    >
                      −
                    </button>
                    <span
                      className="w-12 text-center text-xl font-semibold tabular-nums"
                      aria-label={`Quantité de ${ligne.nom}`}
                    >
                      {ligne.quantite}
                    </span>
                    <button
                      type="button"
                      aria-label={`Ajouter un ${ligne.nom}`}
                      onClick={() => changerQuantite(ligne, 1)}
                      className={CLASSE_PAS}
                    >
                      +
                    </button>
                  </div>
                  <div className="-mr-4 flex">
                    {ligne.options.length > 0 || ligne.varianteId ? (
                      <LienBorne
                        aria-label={`Modifier ${ligne.nom}`}
                        disabled={charge !== null}
                        onClick={() => void modifier(ligne)}
                        className="px-4 font-semibold text-texte disabled:opacity-40"
                      >
                        Modifier
                      </LienBorne>
                    ) : null}
                    <LienBorne
                      aria-label={`Enlever ${ligne.nom}`}
                      onClick={() => ecrire(lignes.filter((l) => l !== ligne))}
                      className="px-4"
                    >
                      Enlever
                    </LienBorne>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <BoutonBorne variante="doux" onClick={onRetour} className="mt-4">
            <Plus className="size-6" aria-hidden />
            Ajouter un produit
          </BoutonBorne>
          <div className="mt-4 divide-y divide-bordure overflow-hidden rounded-[1.75rem] border border-bordure bg-surface">
            {carte !== null ? (
              <button type="button" onClick={onCarte} className={CLASSE_LIGNE}>
                <span className="min-w-0 flex-1 break-words">
                  {carte ? `Carte ${carte}` : "Ajouter ma carte de fidélité"}
                </span>
                <ChevronRight className="size-6 shrink-0 text-texte-doux" aria-hidden />
              </button>
            ) : null}
            {avecCode ? (
              <div className="p-6">
                <ChampCodePromo promo={promo} onChange={onChange} />
              </div>
            ) : (
              <button type="button" onClick={() => setAvecCode(true)} className={CLASSE_LIGNE}>
                <span className="flex-1">J&apos;ai un code promo</span>
                <ChevronRight className="size-6 shrink-0 text-texte-doux" aria-hidden />
              </button>
            )}
          </div>
        </>
      )}
      {modifiee ? (
        <ComposerProduit
          key={modifiee.ligne.cleLocale}
          produit={modifiee.produit}
          devise={devise}
          initiale={modifiee.ligne}
          libelleAjout="Enregistrer"
          epure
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
      onRetour={() => {
        if (!choisi) onRetour();
      }}
      centre
    >
      <div className="flex flex-col gap-5">
        <p className="mb-9 text-center">
          <span className="block text-xl text-texte-doux">Total à payer</span>
          <span className="mt-2 block text-6xl font-black tracking-tight tabular-nums">
            {total}
          </span>
        </p>
        <MessageErreur>{erreur}</MessageErreur>
        {choix.map(({ paiement, titre, detail, Icone }) => (
          <button
            key={paiement}
            type="button"
            disabled={choisi !== null}
            aria-busy={choisi === paiement || undefined}
            onClick={() => onPayer(paiement)}
            className={cn(
              CARTE,
              "flex min-h-36 items-center gap-6 p-6 text-left transition active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
            )}
          >
            <span
              aria-hidden
              className="flex size-20 shrink-0 items-center justify-center rounded-full bg-marque text-sur-marque"
            >
              {choisi === paiement ? (
                <LoaderCircle className="size-9 animate-spin" />
              ) : (
                <Icone className="size-9" strokeWidth={2} />
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-[1.75rem] font-extrabold tracking-tight">{titre}</span>
              <span className="mt-1 block text-balance text-lg leading-snug text-texte-doux">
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
    <main className={cn(MARGE, "flex h-full flex-col items-center py-12 text-center")}>
      <div role="status" className="my-auto flex flex-col items-center">
        <span className="flex size-20 items-center justify-center rounded-full bg-succes text-white">
          <Check className="size-10" strokeWidth={3} aria-hidden />
        </span>
        <h1 className="mt-10 text-4xl font-black tracking-tight">
          {ticket ? "Prenez votre ticket" : "Retenez votre numéro"}
        </h1>
        <p
          data-testid="numero-borne"
          className="mt-6 text-[9rem] font-black leading-none tracking-tight tabular-nums"
        >
          {numero}
        </p>
        <p className="mt-8 max-w-sm text-balance text-2xl leading-snug text-texte-doux">
          Présentez-vous au comptoir pour payer.
        </p>
        {essai ? (
          <p className="mt-8 text-lg text-texte-doux">
            Essai : aucune commande n&apos;est envoyée.
          </p>
        ) : null}
      </div>
      <div aria-hidden className="mb-7 h-1.5 w-40 overflow-hidden rounded-full bg-bordure">
        <div
          className="h-full origin-left bg-texte transition-transform ease-linear"
          style={{
            transform: parti ? "scaleX(0)" : "scaleX(1)",
            transitionDuration: `${CONFIRMATION_S}s`,
          }}
        />
      </div>
      <BoutonBorne variante="doux" onClick={onFin}>
        Terminer
      </BoutonBorne>
    </main>
  );
}
