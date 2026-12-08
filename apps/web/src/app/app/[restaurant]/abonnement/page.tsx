import type { Metadata } from "next";
import { Check, Lock } from "lucide-react";
import { formaterMontant, STATUTS_ABONNEMENT, MOYENS_REGLEMENT } from "@restoeat/shared";
import {
  Alerte,
  Badge,
  Bouton,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { stripeConfigure } from "@/lib/stripe";
import { payerParCarte } from "@/modules/abonnements/actions";
import {
  abonnementRestaurant,
  coordonneesPaiement,
  fonctionnalitesRestaurant,
  formules,
  paiementsRestaurant,
  prixPour,
} from "@/modules/abonnements/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Abonnement" };

const TONS_STATUT = {
  essai: "info",
  actif: "succes",
  en_retard: "alerte",
  annule: "danger",
} as const;

const MESSAGES_RETOUR: Record<string, { ton: "info" | "danger"; texte: string }> = {
  "en-cours": {
    ton: "info",
    texte: "Paiement reçu par Stripe. L'abonnement est prolongé dès la confirmation de la banque.",
  },
  annule: { ton: "info", texte: "Le paiement par carte a été annulé. Rien n'a été débité." },
  indisponible: {
    ton: "danger",
    texte: "Le paiement par carte n'est pas disponible pour le moment.",
  },
};

export default async function PageAbonnement({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ paiement?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "abonnement.gerer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [abonnement, catalogue, paiements, fonctionnalites, coordonnees, { paiement }] =
    await Promise.all([
      abonnementRestaurant(restaurant.id),
      formules(),
      paiementsRestaurant(restaurant.id),
      fonctionnalitesRestaurant(restaurant.id),
      coordonneesPaiement(),
      searchParams,
    ]);
  const retour = paiement ? MESSAGES_RETOUR[paiement] : undefined;
  const carteDisponible = stripeConfigure();
  const libelleMoyen = (moyen: string) =>
    moyen === "carte_stripe"
      ? "Carte bancaire"
      : (MOYENS_REGLEMENT.find((m) => m.valeur === moyen)?.libelle ?? moyen);

  return (
    <>
      <h1 className="text-2xl font-bold">Abonnement</h1>
      {retour ? <Alerte ton={retour.ton}>{retour.texte}</Alerte> : null}

      {abonnement ? (
        <Carte>
          <div className="flex flex-wrap items-center gap-3">
            <TitreCarte>Formule {abonnement.formule.nom}</TitreCarte>
            <Badge ton={TONS_STATUT[abonnement.statut]}>
              {STATUTS_ABONNEMENT[abonnement.statut]}
            </Badge>
          </div>
          <DescriptionCarte>
            {abonnement.statut === "essai" ? "Essai gratuit jusqu'au " : "Payé jusqu'au "}
            {formaterDateHeure(abonnement.periodeFin, restaurant.fuseauHoraire)}.
          </DescriptionCarte>
        </Carte>
      ) : (
        <Alerte ton="danger">Aucun abonnement trouvé. Contactez le support Restoeat.</Alerte>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        {catalogue.map((formule) => {
          const prix = prixPour(formule, restaurant.devise);
          const prixCarte = formule.prix.find((p) => p.devise === "EUR" && p.stripePriceId);
          return (
            <Carte key={formule.id} className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <TitreCarte>{formule.nom}</TitreCarte>
                {abonnement?.formule.code === formule.code ? (
                  <Badge ton="succes">Votre formule</Badge>
                ) : null}
              </div>
              <p className="text-2xl font-bold tabular-nums">
                {prix ? formaterMontant(prix.montant, prix.devise) : "—"}
                <span className="text-sm font-normal text-texte-doux"> / mois</span>
              </p>
              {carteDisponible && prixCarte ? (
                <form action={payerParCarte.bind(null, restaurant.id, formule.code)}>
                  <Bouton type="submit" variante="secondaire" taille="petite">
                    Payer par carte ({formaterMontant(prixCarte.montant, "EUR")})
                  </Bouton>
                </form>
              ) : null}
            </Carte>
          );
        })}
      </section>

      <Carte>
        <TitreCarte>Payer par Mobile Money ou virement</TitreCarte>
        <DescriptionCarte>
          Indiquez le nom de votre restaurant en référence. L&apos;abonnement est prolongé dès que
          l&apos;équipe Restoeat a confirmé la réception du paiement.
        </DescriptionCarte>
        {coordonnees.orangeMoney || coordonnees.wave || coordonnees.virement ? (
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            {coordonnees.orangeMoney ? (
              <div>
                <dt className="text-texte-doux">Orange Money</dt>
                <dd className="font-medium">{coordonnees.orangeMoney}</dd>
              </div>
            ) : null}
            {coordonnees.wave ? (
              <div>
                <dt className="text-texte-doux">Wave</dt>
                <dd className="font-medium">{coordonnees.wave}</dd>
              </div>
            ) : null}
            {coordonnees.virement ? (
              <div className="sm:col-span-3">
                <dt className="text-texte-doux">Virement</dt>
                <dd className="font-medium whitespace-pre-line">{coordonnees.virement}</dd>
              </div>
            ) : null}
          </dl>
        ) : (
          <p className="mt-4 text-sm text-texte-doux">
            Les coordonnées de paiement seront bientôt affichées ici. Contactez le support Restoeat
            pour payer votre abonnement.
          </p>
        )}
      </Carte>

      <Carte>
        <TitreCarte>Fonctionnalités de votre formule</TitreCarte>
        <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          {fonctionnalites.map((fonctionnalite) => (
            <li key={fonctionnalite.code} className="flex items-start gap-2">
              {fonctionnalite.active ? (
                <Check className="mt-0.5 size-4 shrink-0 text-succes" aria-hidden />
              ) : (
                <Lock className="mt-0.5 size-4 shrink-0 text-premium" aria-hidden />
              )}
              <span className={fonctionnalite.active ? "" : "text-texte-doux"}>
                {fonctionnalite.libelle}
                {fonctionnalite.active && fonctionnalite.avecLimite
                  ? ` : ${fonctionnalite.limite === null ? "illimité" : fonctionnalite.limite}`
                  : ""}
                {fonctionnalite.active ? "" : " (Premium)"}
              </span>
            </li>
          ))}
        </ul>
      </Carte>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Paiements</h2>
        {paiements.length === 0 ? (
          <p className="text-sm text-texte-doux">Aucun paiement enregistré.</p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <EnTete>Date</EnTete>
                <EnTete>Montant</EnTete>
                <EnTete>Moyen</EnTete>
                <EnTete>Période payée jusqu&apos;au</EnTete>
              </tr>
            </thead>
            <tbody>
              {paiements.map((ligne) => (
                <tr key={ligne.id}>
                  <Cellule className="whitespace-nowrap">
                    {formaterDateHeure(ligne.creeLe, restaurant.fuseauHoraire)}
                  </Cellule>
                  <Cellule className="tabular-nums">
                    {formaterMontant(ligne.montant, ligne.devise)}
                  </Cellule>
                  <Cellule>{libelleMoyen(ligne.moyen)}</Cellule>
                  <Cellule className="whitespace-nowrap">
                    {formaterDateHeure(ligne.periodeFin, restaurant.fuseauHoraire)}
                  </Cellule>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </section>
    </>
  );
}
