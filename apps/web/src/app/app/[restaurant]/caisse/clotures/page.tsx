import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant, formaterTaux } from "@restoeat/shared";
import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { decalerJour } from "@/lib/dates";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { cloturerJournee } from "@/modules/caisse/actions";
import { FormulaireCloture } from "@/modules/caisse/composants/formulaire-cloture";
import { cloturesRestaurant } from "@/modules/caisse/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Clôtures de caisse" };

const LIBELLES = { journaliere: "Journée", mensuelle: "Mois", annuelle: "Année" } as const;

export default async function PageClotures({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "caisse.cloturer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const supabase = await creerClientServeur();
  const [clotures, { data: aujourdhui }] = await Promise.all([
    cloturesRestaurant(restaurant.id),
    supabase.rpc("jour_service", { restaurant: restaurant.id }),
  ]);
  const hier = decalerJour(aujourdhui as string, -1);
  const devise = restaurant.devise;
  const montant = (valeur: number) => formaterMontant(Number(valeur), devise);

  return (
    <>
      <Link
        href={`/app/${slug}/caisse`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Caisse
      </Link>
      <h1 className="text-2xl font-bold">Clôtures de caisse</h1>
      <Carte>
        <TitreCarte>Clôturer une journée terminée</TitreCarte>
        <div className="mt-3">
          <FormulaireCloture
            action={cloturerJournee.bind(null, restaurant.id)}
            jourPropose={hier}
            maximum={hier}
          />
        </div>
      </Carte>
      <Carte>
        <TitreCarte>Archives</TitreCarte>
        <DescriptionCarte>
          Exportez les encaissements et les clôtures d&apos;une période (fichier CSV lisible dans
          Excel).
        </DescriptionCarte>
        <form
          action={`/app/${slug}/caisse/export`}
          method="get"
          className="mt-3 flex flex-wrap items-end gap-3"
        >
          <label className="flex flex-col gap-1 text-sm font-medium">
            Du
            <input
              type="date"
              name="du"
              defaultValue={decalerJour(aujourdhui as string, -30)}
              className="h-11 rounded-xl border border-bordure bg-surface px-3"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Au
            <input
              type="date"
              name="au"
              defaultValue={aujourdhui as string}
              className="h-11 rounded-xl border border-bordure bg-surface px-3"
            />
          </label>
          <button
            type="submit"
            className="h-11 rounded-xl border border-bordure px-4 font-semibold hover:bg-surface-relief"
          >
            Exporter
          </button>
        </form>
      </Carte>
      {clotures.length === 0 ? (
        <Carte>
          <p className="text-texte-doux">Aucune clôture pour le moment.</p>
        </Carte>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Clôtures">
          {clotures.map((cloture) => (
            <li key={cloture.id}>
              <Carte>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge ton={cloture.type === "journaliere" ? "neutre" : "info"}>
                    {LIBELLES[cloture.type]}
                  </Badge>
                  <span className="font-semibold">
                    {cloture.periodeDebut === cloture.periodeFin
                      ? cloture.periodeDebut
                      : `${cloture.periodeDebut} → ${cloture.periodeFin}`}
                  </span>
                  <span className="ml-auto text-sm text-texte-doux">
                    {cloture.totaux.commandes} commandes · CA{" "}
                    {montant(cloture.totaux.chiffre_affaires)}
                  </span>
                </div>
                <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <p className="font-medium">Par moyen de paiement</p>
                    {cloture.totaux.par_moyen.length === 0 ? (
                      <p className="text-texte-doux">Aucun encaissement.</p>
                    ) : (
                      cloture.totaux.par_moyen.map((ligne) => (
                        <p key={ligne.moyen} className="flex justify-between">
                          <span>{ligne.moyen}</span>
                          <span>{montant(ligne.total)}</span>
                        </p>
                      ))
                    )}
                    <p className="flex justify-between border-t border-bordure font-semibold">
                      <span>Encaissé</span>
                      <span>{montant(cloture.totaux.encaisse)}</span>
                    </p>
                    {Number(cloture.totaux.rembourse) > 0 ? (
                      <p className="flex justify-between">
                        <span>Remboursé</span>
                        <span>{montant(cloture.totaux.rembourse)}</span>
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <p className="font-medium">Par taux de TVA</p>
                    {cloture.totaux.par_tva.map((ligne) => (
                      <p key={ligne.taux_pdm} className="flex justify-between">
                        <span>
                          {formaterTaux(ligne.taux_pdm)} % sur {montant(ligne.base_ttc)}
                        </span>
                        <span>{montant(ligne.tva)}</span>
                      </p>
                    ))}
                    {Number(cloture.totaux.remises) > 0 ? (
                      <p className="flex justify-between">
                        <span>Remises</span>
                        <span>{montant(cloture.totaux.remises)}</span>
                      </p>
                    ) : null}
                  </div>
                </div>
                <p className="mt-2 truncate font-mono text-xs text-texte-doux">
                  Empreinte {cloture.empreinte}
                </p>
              </Carte>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
