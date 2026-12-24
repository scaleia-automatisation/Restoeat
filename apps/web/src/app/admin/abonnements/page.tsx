import type { Metadata } from "next";
import Link from "next/link";
import {
  formaterMontant,
  estDevise,
  montantPourSaisie,
  nomDevise,
  STATUTS_ABONNEMENT,
  type StatutAbonnement,
} from "@restoeat/shared";
import {
  Badge,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { stripeConfigure } from "@/lib/stripe";
import { modifierPrixFormule } from "@/modules/admin/actions";
import { BadgeStatut } from "@/modules/admin/composants/badge-statut";
import { Filtres } from "@/modules/admin/composants/filtres";
import { FormulairePrix } from "@/modules/admin/composants/formulaire-prix";
import { listeAbonnements, revenusAbonnements } from "@/modules/admin/requetes";
import { formules } from "@/modules/abonnements/requetes";

export const metadata: Metadata = { title: "Abonnements" };

const TONS = { essai: "info", actif: "succes", en_retard: "alerte", annule: "danger" } as const;

const OPTIONS_STATUT = [
  { valeur: "", libelle: "Tous" },
  ...(Object.keys(STATUTS_ABONNEMENT) as StatutAbonnement[]).map((statut) => ({
    valeur: statut,
    libelle: STATUTS_ABONNEMENT[statut],
  })),
];

export default async function PageAbonnementsAdmin({
  searchParams,
}: {
  searchParams: Promise<{ statut?: string; q?: string }>;
}) {
  const { statut, q } = await searchParams;
  const [tous, revenus, catalogue] = await Promise.all([
    listeAbonnements(statut),
    revenusAbonnements(),
    formules(),
  ]);
  const stripeActif = stripeConfigure();
  const recherche = q?.trim().toLocaleLowerCase("fr") ?? "";
  const abonnements = recherche
    ? tous.filter((ligne) => ligne.restaurants?.nom.toLocaleLowerCase("fr").includes(recherche))
    : tous;

  return (
    <>
      <h1 className="text-2xl font-bold">Abonnements</h1>

      <Carte>
        <TitreCarte>Encaissé sur 30 jours</TitreCarte>
        {revenus.length === 0 ? (
          <DescriptionCarte>Aucun paiement sur les 30 derniers jours.</DescriptionCarte>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-6">
            {revenus.map((ligne) => (
              <li key={ligne.devise}>
                <p className="text-2xl font-bold tabular-nums">
                  {estDevise(ligne.devise)
                    ? formaterMontant(ligne.montant, ligne.devise)
                    : ligne.montant}
                </p>
                <p className="text-sm text-texte-doux">
                  {ligne.paiements} paiement{ligne.paiements > 1 ? "s" : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Carte>

      <Filtres
        recherche={q}
        libelleRecherche="Restaurant"
        statut={statut}
        optionsStatut={OPTIONS_STATUT}
      />
      {abonnements.length === 0 ? (
        <p className="text-texte-doux">Aucun abonnement.</p>
      ) : (
        <Tableau>
          <thead>
            <tr>
              <EnTete>Restaurant</EnTete>
              <EnTete>Formule</EnTete>
              <EnTete>Abonnement</EnTete>
              <EnTete>Restaurant</EnTete>
              <EnTete>Échéance</EnTete>
              <EnTete>Paiement</EnTete>
            </tr>
          </thead>
          <tbody>
            {abonnements.map((ligne) => (
              <tr key={ligne.id}>
                <Cellule>
                  {ligne.restaurants ? (
                    <Link
                      href={`/admin/restaurants/${ligne.restaurants.id}`}
                      className="font-medium text-marque hover:underline"
                    >
                      {ligne.restaurants.nom}
                    </Link>
                  ) : (
                    "—"
                  )}
                </Cellule>
                <Cellule>{ligne.plans_tarifaires?.nom ?? "—"}</Cellule>
                <Cellule>
                  <Badge ton={TONS[ligne.statut]}>{STATUTS_ABONNEMENT[ligne.statut]}</Badge>
                </Cellule>
                <Cellule>
                  {ligne.restaurants ? <BadgeStatut statut={ligne.restaurants.statut} /> : null}
                </Cellule>
                <Cellule className="whitespace-nowrap">
                  {formaterDateHeure(ligne.periode_fin)}
                </Cellule>
                <Cellule>
                  {ligne.mode_facturation === "stripe" ? "Carte (Stripe)" : "Manuel"}
                </Cellule>
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}

      <Carte>
        <TitreCarte>Prix des formules</TitreCarte>
        <DescriptionCarte>
          Prix mensuels affichés aux restaurants selon leur monnaie (le franc CFA sert de référence
          pour le dirham). Le paiement par carte utilise le prix en euros et son identifiant Stripe
          {stripeActif ? "." : " ; Stripe n'est pas configuré sur ce serveur."}
        </DescriptionCarte>
        <div className="mt-4 flex flex-col gap-6">
          {catalogue.map((formule) => (
            <div key={formule.id} className="flex flex-col gap-3">
              <h3 className="font-semibold">{formule.nom}</h3>
              {formule.prix.map((prix) => (
                <FormulairePrix
                  key={prix.devise}
                  action={modifierPrixFormule.bind(null, formule.id, prix.devise)}
                  libelle={`Prix en ${nomDevise(prix.devise)}`}
                  devise={prix.devise}
                  montant={montantPourSaisie(prix.montant, prix.devise)}
                  stripePriceId={prix.stripePriceId ?? ""}
                  avecStripe={prix.devise === "EUR"}
                />
              ))}
            </div>
          ))}
        </div>
      </Carte>
    </>
  );
}
