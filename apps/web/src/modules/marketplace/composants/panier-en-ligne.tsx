"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  formaterMontant,
  libelleRemise,
  MONTANTS_FIDELITE,
  POINTS_REDUCTION,
  type CommandeEnLigne,
  type Devise,
} from "@restoeat/shared";
import { Alerte, Bouton, Carte, Champ, Selection, TitreCarte } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ChoixQuartier } from "@/modules/lieux/composants/choix-quartier";
import { libellePrixLivraison, type QuartierLivre } from "@/modules/lieux/quartiers";
import { ListeChoix } from "@/modules/commandes/composants/liste-choix";
import {
  ecrirePanier,
  totalPanier,
  usePanier,
  type LignePanier,
} from "@/modules/marketplace/panier";
import { VignettePlat } from "@/modules/marketplace/composants/vignette-plat";
import { PointsEnLigne } from "@/modules/fidelite/composants/points-en-ligne";
import { pointsUtilisables } from "@/modules/fidelite/composants/reduction-points";
import {
  ChampCodePromo,
  useCodePromo,
  type VerifierCodePromo,
} from "@/modules/promos/composants/champ-code-promo";

export type ResultatCommandeEnLigne = { ok: true; code: string } | { ok: false; message: string };

export interface ModeDisponible {
  /** « sur_place » : commande depuis le QR code d'une table ou d'un chevalet. */
  mode: "click_collect" | "livraison" | "sur_place";
  desQuePossible: boolean;
  delaiMinutes: number;
  creneaux: { valeur: string; libelle: string }[];
  frais: number;
  minimum: number;
  /** Texte libre, montré tant que le restaurant n'a coché aucun quartier. */
  zone: string | null;
  quartiers: QuartierLivre[];
  modalites: string | null;
}

/** Panier et validation : retrait, livraison ou sur place (QR code), créneau, adresse, coordonnées. */
export function PanierEnLigne({
  slug,
  surBorne = false,
  devise,
  modes,
  emplacement = null,
  images = {},
  passer,
  client = null,
  verifierPromo,
  fidelite = null,
}: {
  slug: string;
  /** Borne du restaurant : les liens gardent le client sur la borne (R17.22). */
  surBorne?: boolean;
  devise: Devise;
  modes: ModeDisponible[];
  /** Table ou chevalet scanné (QR code). */
  emplacement?: string | null;
  /** URL de l'image de chaque produit, par identifiant (vignettes du panier). */
  images?: Record<string, string>;
  passer: (saisie: CommandeEnLigne) => Promise<ResultatCommandeEnLigne>;
  /** Client connecté : coordonnées préremplies, commande rangée dans « Mes commandes ». */
  client?: { prenom: string; nom: string; telephone: string; email: string } | null;
  verifierPromo: VerifierCodePromo;
  /** Points du client connecté ; `null` : fidélité désactivée. */
  fidelite?: { points: number | null } | null;
}) {
  const router = useRouter();
  const suiteBorne = surBorne ? "?borne=1" : "";
  const lignes = usePanier(slug);
  const [erreur, setErreur] = useState<string | null>(null);
  const [modeChoisi, setModeChoisi] = useState(modes[0]?.mode ?? "click_collect");
  const surPlace = modeChoisi === "sur_place";
  const [position, setPosition] = useState<{ latitude: number; longitude: number } | null>(null);
  const [quartier, setQuartier] = useState<QuartierLivre | null>(null);
  const [messagePosition, setMessagePosition] = useState<string | null>(null);
  const reglage = modes.find((m) => m.mode === modeChoisi) ?? modes[0];
  const [enCours, demarrer] = useTransition();
  const cle = useRef<string | null>(null);
  const promo = useCodePromo(verifierPromo);
  const [pointsDemandes, setPointsDemandes] = useState(false);
  const sousTotal = totalPanier(lignes);
  const reductionCode = promo.reduction(sousTotal);
  const avecPoints =
    pointsDemandes &&
    pointsUtilisables(fidelite?.points ?? null, sousTotal - reductionCode, devise);
  const reductionPoints = avecPoints ? MONTANTS_FIDELITE[devise] : 0;
  const montant = (valeur: number) => formaterMontant(valeur, devise);

  function changerQuantite(ligne: LignePanier, quantite: number) {
    ecrirePanier(
      slug,
      quantite <= 0
        ? lignes.filter((l) => l.cleLocale !== ligne.cleLocale)
        : lignes.map((l) =>
            l.cleLocale === ligne.cleLocale ? { ...l, quantite: Math.min(99, quantite) } : l,
          ),
    );
    cle.current = null;
  }

  function valider(formData: FormData) {
    setErreur(null);
    if (!promo.pret()) {
      setErreur("Vérifiez le code promo, ou effacez-le.");
      return;
    }
    cle.current ??= crypto.randomUUID();
    const creneau = String(formData.get("creneau") ?? "");
    const saisie: CommandeEnLigne = {
      cle: cle.current,
      mode: modeChoisi,
      livraison:
        modeChoisi === "livraison"
          ? {
              adresse: String(formData.get("adresse") ?? ""),
              quartierId: quartier?.id ?? null,
              indications: String(formData.get("indications") ?? ""),
              latitude: position?.latitude ?? null,
              longitude: position?.longitude ?? null,
            }
          : null,
      programmeePour: creneau && creneau !== "asap" ? creneau : null,
      client: {
        prenom: String(formData.get("prenom") ?? ""),
        nom: String(formData.get("nom") ?? ""),
        telephone: String(formData.get("telephone") ?? ""),
        email: String(formData.get("email") ?? ""),
      },
      instructions: String(formData.get("instructions") ?? ""),
      codePromo: promo.code,
      utiliserPoints: avecPoints,
      carteFidelite: String(formData.get("carteFidelite") ?? ""),
      lignes: lignes.map((ligne) => ({
        produitId: ligne.produitId,
        varianteId: ligne.varianteId,
        quantite: ligne.quantite,
        instructions: ligne.instructions,
        options: ligne.options,
      })),
    };
    demarrer(async () => {
      const resultat = await passer(saisie);
      if (resultat.ok) {
        ecrirePanier(slug, []);
        router.push(`/suivi/${resultat.code}`);
      } else {
        setErreur(resultat.message);
      }
    });
  }

  if (lignes.length === 0) {
    return (
      <Carte>
        <p className="text-texte-doux">Votre panier est vide.</p>
        <Link
          href={surBorne ? `/restaurants/${slug}/commander?borne=1` : `/restaurants/${slug}`}
          className="mt-3 inline-block font-medium text-marque hover:underline"
        >
          Voir la carte
        </Link>
      </Carte>
    );
  }

  function localiser() {
    if (!("geolocation" in navigator)) {
      setMessagePosition("La localisation n'est pas disponible sur cet appareil.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPosition({ latitude: p.coords.latitude, longitude: p.coords.longitude });
        setMessagePosition("Position ajoutée : le restaurant vous trouvera plus facilement.");
      },
      () => setMessagePosition("Position refusée : l'adresse suffit."),
      { timeout: 10_000 },
    );
  }

  const optionsCreneau = reglage
    ? [
        ...(reglage.desQuePossible
          ? [
              {
                valeur: "asap",
                libelle: `Dès que possible${reglage.delaiMinutes > 0 ? ` (environ ${reglage.delaiMinutes} min)` : ""}`,
              },
            ]
          : []),
        ...reglage.creneaux,
      ]
    : [];
  const parQuartier = modeChoisi === "livraison" && (reglage?.quartiers.length ?? 0) > 0;
  const quartierAChoisir = parQuartier && !quartier;
  const frais =
    modeChoisi !== "livraison" ? 0 : parQuartier ? (quartier?.prix ?? 0) : (reglage?.frais ?? 0);
  const reduction = reductionCode + reductionPoints;
  const aPayer = sousTotal - reduction + frais;
  const sousMinimum = modeChoisi === "livraison" && sousTotal < (reglage?.minimum ?? 0);

  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <Carte>
        <TitreCarte>Votre panier</TitreCarte>
        <ul className="mt-3 divide-y divide-bordure" aria-label="Panier">
          {lignes.map((ligne) => (
            <li key={ligne.cleLocale} className="flex items-center gap-3 py-3">
              <VignettePlat url={images[ligne.produitId]} className="size-14 sm:size-16" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0 break-words text-lg font-bold">{ligne.nom}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      className="size-9 rounded-lg border border-bordure"
                      aria-label={`Retirer un ${ligne.nom}`}
                      onClick={() => changerQuantite(ligne, ligne.quantite - 1)}
                    >
                      −
                    </button>
                    <span
                      className="w-6 text-center font-semibold"
                      aria-label={`Quantité de ${ligne.nom}`}
                    >
                      {ligne.quantite}
                    </span>
                    <button
                      type="button"
                      className="size-9 rounded-lg border border-bordure"
                      aria-label={`Ajouter un ${ligne.nom}`}
                      onClick={() => changerQuantite(ligne, ligne.quantite + 1)}
                    >
                      +
                    </button>
                  </span>
                </span>
                <ListeChoix lignes={ligne.details} />
                <span className="text-sm">{montant(ligne.prixUnitaire * ligne.quantite)}</span>
              </span>
            </li>
          ))}
        </ul>
        <Link
          href={`/restaurants/${slug}/commander${suiteBorne}`}
          className="mt-2 inline-flex min-h-11 items-center font-medium text-marque hover:underline"
        >
          + Ajouter un autre produit
        </Link>
        <div className="mt-3 max-w-sm">
          <ChampCodePromo promo={promo} onChange={() => (cle.current = null)} />
        </div>
        {fidelite ? (
          <PointsEnLigne
            panier={`/restaurants/${slug}/panier${suiteBorne}`}
            devise={devise}
            points={fidelite.points}
            connecte={client !== null}
            montant={sousTotal - reductionCode}
            utilises={avecPoints}
            onChanger={(utiliser) => {
              setPointsDemandes(utiliser);
              cle.current = null;
            }}
          />
        ) : null}
        {reduction > 0 ? (
          <>
            <p className="mt-3 flex justify-between text-sm">
              <span>Sous-total</span>
              <span>{montant(sousTotal)}</span>
            </p>
            {reductionCode > 0 ? (
              <p className="mt-1 flex justify-between text-sm font-semibold text-succes">
                <span>{libelleRemise(promo.code, promo.pourcentage)}</span>
                <span data-testid="reduction-panier">− {montant(reductionCode)}</span>
              </p>
            ) : null}
            {reductionPoints > 0 ? (
              <p className="mt-1 flex justify-between text-sm font-semibold text-succes">
                <span>{POINTS_REDUCTION} points de fidélité</span>
                <span data-testid="reduction-points">− {montant(reductionPoints)}</span>
              </p>
            ) : null}
          </>
        ) : null}
        {frais > 0 || parQuartier ? (
          <p className="mt-3 flex justify-between text-sm">
            <span>Frais de livraison{parQuartier && quartier ? ` · ${quartier.nom}` : ""}</span>
            <span data-testid="frais-livraison">
              {quartierAChoisir ? "selon le quartier" : libellePrixLivraison(frais, devise)}
            </span>
          </p>
        ) : null}
        <p className="mt-3 flex justify-between text-lg font-bold">
          <span>Total</span>
          <span data-testid="total-panier">{montant(aPayer)}</span>
        </p>
        <p className="mt-1 text-sm text-texte-doux">
          {modeChoisi === "livraison"
            ? "Paiement à la livraison. Aucun paiement en ligne."
            : surPlace
              ? "Paiement sur place, au comptoir ou à table. Aucun paiement en ligne."
              : "Paiement au restaurant, au moment du retrait. Aucun paiement en ligne."}
        </p>
      </Carte>

      <Carte>
        <TitreCarte>
          {modeChoisi === "livraison"
            ? "Livraison"
            : surPlace
              ? `Sur place${emplacement ? ` · ${emplacement}` : ""}`
              : "À emporter"}
        </TitreCarte>
        {modes.length > 1 ? (
          <fieldset className="mt-3 flex gap-2" aria-label="Mode de commande">
            {modes.map((m) => (
              <label
                key={m.mode}
                className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-bordure px-3 py-2 text-sm font-medium has-[:checked]:border-marque has-[:checked]:bg-surface-relief"
              >
                <input
                  type="radio"
                  name="mode"
                  value={m.mode}
                  checked={modeChoisi === m.mode}
                  onChange={() => {
                    setModeChoisi(m.mode);
                    cle.current = null;
                  }}
                  className="size-4"
                />
                {m.mode === "livraison" ? "Livraison" : "À emporter"}
              </label>
            ))}
          </fieldset>
        ) : null}
        {modeChoisi === "livraison" && reglage ? (
          <p className="mt-3 text-sm text-texte-doux">
            {[
              reglage.zone && !parQuartier ? `Zone : ${reglage.zone}.` : null,
              reglage.minimum > 0 ? `Minimum de commande : ${montant(reglage.minimum)}.` : null,
              reglage.modalites,
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
        ) : null}
        {sousMinimum ? (
          <Alerte ton="alerte" className="mt-3">
            Ajoutez {montant((reglage?.minimum ?? 0) - sousTotal)} pour atteindre le minimum de
            livraison.
          </Alerte>
        ) : null}
        {optionsCreneau.length === 0 ? (
          <Alerte ton="alerte" className="mt-3">
            {modeChoisi === "livraison"
              ? "Le restaurant ne livre pas pour le moment."
              : "Le restaurant ne prend pas de commande à emporter pour le moment."}
          </Alerte>
        ) : (
          <>
            {parQuartier && reglage ? (
              <div className="mt-3">
                <ChoixQuartier
                  quartiers={reglage.quartiers}
                  devise={devise}
                  choisi={quartier}
                  onChoisir={(choix) => {
                    setQuartier(choix);
                    cle.current = null;
                  }}
                />
              </div>
            ) : null}
            <form
              onSubmit={(evenement) => {
                // Pas d'action de formulaire : React viderait les champs après une erreur.
                evenement.preventDefault();
                valider(new FormData(evenement.currentTarget));
              }}
              // Première étape d'une livraison : le quartier. La suite garde ce qui est déjà saisi.
              className={cn("mt-3 flex flex-col gap-3", quartierAChoisir && "hidden")}
              aria-label="Valider la commande"
              noValidate
            >
              {surPlace ? (
                <p className="text-sm text-texte-doux">
                  Le restaurant prépare votre commande et vous la sert sur place.
                </p>
              ) : (
                <Selection
                  key={modeChoisi}
                  libelle={modeChoisi === "livraison" ? "Heure de livraison" : "Heure de retrait"}
                  name="creneau"
                  options={optionsCreneau}
                />
              )}
              {modeChoisi === "livraison" ? (
                <>
                  <Champ
                    libelle="Adresse de livraison"
                    name="adresse"
                    autoComplete="street-address"
                    maxLength={300}
                    required
                  />
                  <Champ
                    libelle="Indications (facultatif)"
                    name="indications"
                    maxLength={300}
                    aide="Étage, repère, code d'accès…"
                  />
                  <div className="flex flex-col gap-1">
                    <Bouton type="button" variante="secondaire" taille="petite" onClick={localiser}>
                      Ajouter ma position
                    </Bouton>
                    {messagePosition ? (
                      <p className="text-sm text-texte-doux">{messagePosition}</p>
                    ) : null}
                  </div>
                </>
              ) : null}
              {client ? (
                <p className="text-sm text-texte-doux">
                  Connecté : cette commande apparaîtra dans{" "}
                  <Link
                    href="/compte/commandes"
                    className="font-medium text-marque hover:underline"
                  >
                    Mes commandes
                  </Link>
                  .
                </p>
              ) : (
                <p className="text-sm text-texte-doux">
                  Commande sans compte possible.{" "}
                  <Link
                    href={`/inscription?suivant=${encodeURIComponent(`/restaurants/${slug}/panier${suiteBorne}`)}`}
                    className="font-medium text-marque hover:underline"
                  >
                    Créer un compte
                  </Link>{" "}
                  pour retrouver vos commandes.
                </p>
              )}
              <Champ
                libelle="Prénom"
                name="prenom"
                autoComplete="given-name"
                required
                maxLength={60}
                defaultValue={client?.prenom}
              />
              <Champ
                libelle="Nom (facultatif)"
                name="nom"
                autoComplete="family-name"
                maxLength={60}
                defaultValue={client?.nom}
              />
              <Champ
                libelle={surPlace ? "Téléphone (facultatif)" : "Téléphone"}
                name="telephone"
                type="tel"
                autoComplete="tel"
                required={!surPlace}
                defaultValue={client?.telephone}
                aide="Le restaurant vous appelle en cas de besoin."
              />
              <Champ
                libelle="E-mail (facultatif)"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                defaultValue={client?.email}
                aide="Pour recevoir la confirmation et le lien de suivi."
              />
              <Champ libelle="Instructions (facultatif)" name="instructions" maxLength={500} />
              <Champ
                libelle="Carte de fidélité (facultatif)"
                name="carteFidelite"
                autoComplete="off"
                maxLength={30}
                aide="Le code inscrit sur votre carte."
              />
              {erreur ? <Alerte ton="danger">{erreur}</Alerte> : null}
              <Bouton type="submit" taille="grande" enCours={enCours} disabled={sousMinimum}>
                Valider la commande · {montant(aPayer)}
              </Bouton>
            </form>
          </>
        )}
      </Carte>
    </div>
  );
}
