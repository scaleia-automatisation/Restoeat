import type { Metadata } from "next";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { Alerte, Carte, Cellule, EnTete, Tableau, TitreCarte } from "@/components/ui";
import { ChoixPeriode } from "@/modules/statistiques/composants/choix-periode";
import { LIBELLES_ORIGINES } from "@/modules/statistiques/libelles";
import { bornesPeriode } from "@/modules/statistiques/periodes";
import { statistiquesGlobales } from "@/modules/statistiques/requetes";

export const metadata: Metadata = { title: "Statistiques de la plateforme" };

/** Statistiques globales du Super Admin (R20.1), montants par monnaie. */
export default async function PageStatistiquesAdmin({
  searchParams,
}: {
  searchParams: Promise<{ periode?: string; du?: string; au?: string }>;
}) {
  const { periode: demandee, du, au } = await searchParams;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const { periode, debut, fin } = bornesPeriode(demandee ?? "mois", aujourdhui, du, au);
  const stats = await statistiquesGlobales(debut, fin);

  return (
    <>
      <h1 className="text-2xl font-bold">Statistiques de la plateforme</h1>
      <Carte>
        <ChoixPeriode base="/admin/statistiques" periode={periode} debut={debut} fin={fin} />
        <p className="mt-3 text-sm text-texte-doux">
          Du {debut} au {fin}. Commandes annulées exclues ; montants séparés par monnaie.
        </p>
      </Carte>
      {!stats ? (
        <Alerte ton="danger">
          Statistiques indisponibles. La double authentification est-elle active ?
        </Alerte>
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-2" aria-label="Indicateurs de la plateforme">
            <Carte>
              <dt className="text-sm text-texte-doux">Restaurants avec des commandes</dt>
              <dd className="text-2xl font-bold">{stats.restaurants_actifs}</dd>
            </Carte>
            <Carte>
              <dt className="text-sm text-texte-doux">Nouveaux restaurants</dt>
              <dd className="text-2xl font-bold">{stats.nouveaux_restaurants}</dd>
            </Carte>
          </dl>
          <div className="grid gap-4 md:grid-cols-2">
            <Carte>
              <TitreCarte>Volume par monnaie</TitreCarte>
              <ul className="mt-3 flex flex-col gap-1 text-sm" aria-label="Volume par monnaie">
                {stats.par_devise.map((d) => (
                  <li key={d.devise} className="flex justify-between gap-3">
                    <span>{d.commandes} commandes</span>
                    <span className="font-medium">
                      {formaterMontant(d.chiffre_affaires, d.devise as Devise)}
                    </span>
                  </li>
                ))}
              </ul>
            </Carte>
            <Carte>
              <TitreCarte>Origine des commandes</TitreCarte>
              <ul className="mt-3 flex flex-col gap-1 text-sm" aria-label="Origine des commandes">
                {stats.origines.map((o) => (
                  <li key={o.origine} className="flex justify-between gap-3">
                    <span>{LIBELLES_ORIGINES[o.origine] ?? o.origine}</span>
                    <span className="font-medium">{o.commandes}</span>
                  </li>
                ))}
              </ul>
            </Carte>
          </div>
          <Tableau aria-label="Restaurants les plus actifs">
            <thead>
              <tr>
                <EnTete>Restaurant</EnTete>
                <EnTete className="text-right">Commandes</EnTete>
                <EnTete className="text-right">Chiffre d&apos;affaires</EnTete>
              </tr>
            </thead>
            <tbody>
              {stats.meilleurs_restaurants.map((r) => (
                <tr key={r.slug}>
                  <Cellule>{r.nom}</Cellule>
                  <Cellule className="text-right">{r.commandes}</Cellule>
                  <Cellule className="text-right">
                    {formaterMontant(r.chiffre_affaires, r.devise as Devise)}
                  </Cellule>
                </tr>
              ))}
            </tbody>
          </Tableau>
        </>
      )}
    </>
  );
}
