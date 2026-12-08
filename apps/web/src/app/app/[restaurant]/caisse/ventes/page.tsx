import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import {
  Bouton,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { bornesJournee, decalerJour, formaterHeure } from "@/lib/dates";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { chiffreAffaires, ventesPeriode } from "@/modules/caisses/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Ventes et chiffre d'affaires" };

const VUES = {
  jour: { granularite: "day", jours: 13, libelle: "Par jour (14 derniers jours)" },
  semaine: { granularite: "week", jours: 7 * 12 - 1, libelle: "Par semaine (12 dernières)" },
  mois: { granularite: "month", jours: 365, libelle: "Par mois (12 derniers)" },
} as const;

function libellePeriode(periode: string, vue: keyof typeof VUES): string {
  const [annee, mois, jour] = periode.split("-");
  if (vue === "mois") {
    return new Intl.DateTimeFormat("fr-FR", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${periode}T00:00:00Z`));
  }
  return `${vue === "semaine" ? "Semaine du " : ""}${jour}/${mois}/${annee}`;
}

export default async function PageVentes({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ vue?: string; jour?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "caisse.cloturer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const { vue: vueDemandee, jour: jourDemande } = await searchParams;
  const vue: keyof typeof VUES =
    vueDemandee === "semaine" || vueDemandee === "mois" ? vueDemandee : "jour";
  const supabase = await creerClientServeur();
  const { data: aujourdhui } = await supabase.rpc("jour_service", { restaurant: restaurant.id });
  const fin = aujourdhui as string;
  const jour =
    jourDemande && /^\d{4}-\d{2}-\d{2}$/.test(jourDemande) && jourDemande <= fin
      ? jourDemande
      : fin;
  const bornes = bornesJournee(jour, restaurant.heureDebutJournee, restaurant.fuseauHoraire);
  const [periodes, ventes] = await Promise.all([
    chiffreAffaires(restaurant.id, VUES[vue].granularite, decalerJour(fin, -VUES[vue].jours), fin),
    bornes ? ventesPeriode(restaurant.id, bornes.debut, bornes.fin) : Promise.resolve([]),
  ]);
  const devise = restaurant.devise;
  const montant = (valeur: number) => formaterMontant(valeur, devise);
  const total = periodes.reduce((somme, p) => somme + p.net, 0);

  return (
    <>
      <Link
        href={`/app/${slug}/caisse`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Caisse
      </Link>
      <h1 className="text-2xl font-bold">Ventes et chiffre d&apos;affaires</h1>

      <Carte>
        <TitreCarte>Chiffre d&apos;affaires encaissé</TitreCarte>
        <DescriptionCarte>Encaissements moins remboursements, par période.</DescriptionCarte>
        <nav aria-label="Période" className="mt-3 flex flex-wrap gap-2 text-sm">
          {(Object.keys(VUES) as (keyof typeof VUES)[]).map((cle) => (
            <Link
              key={cle}
              href={`/app/${slug}/caisse/ventes?vue=${cle}`}
              aria-current={cle === vue ? "page" : undefined}
              className={`rounded-xl border px-3 py-2 font-medium ${
                cle === vue ? "border-marque bg-marque text-white" : "border-bordure"
              }`}
            >
              {VUES[cle].libelle}
            </Link>
          ))}
        </nav>
        <div className="mt-4">
          <Tableau aria-label="Chiffre d'affaires">
            <thead>
              <tr>
                <EnTete>Période</EnTete>
                <EnTete>Encaissé</EnTete>
                <EnTete>Remboursé</EnTete>
                <EnTete>Net</EnTete>
                <EnTete>Tickets</EnTete>
              </tr>
            </thead>
            <tbody>
              {[...periodes].reverse().map((p) => (
                <tr key={p.periode}>
                  <Cellule>{libellePeriode(p.periode, vue)}</Cellule>
                  <Cellule>{montant(p.encaisse)}</Cellule>
                  <Cellule>{p.rembourse ? montant(p.rembourse) : "—"}</Cellule>
                  <Cellule className="font-semibold">{montant(p.net)}</Cellule>
                  <Cellule>{p.tickets}</Cellule>
                </tr>
              ))}
            </tbody>
          </Tableau>
        </div>
        <p className="mt-3 font-semibold">Total de la période : {montant(total)}</p>
      </Carte>

      <Carte>
        <TitreCarte>Historique des ventes</TitreCarte>
        <DescriptionCarte>
          Chaque encaissement avec sa date, son heure, le numéro de ticket et son code
          d&apos;encaissement unique.
        </DescriptionCarte>
        <form className="mt-3 flex items-end gap-2" method="get">
          <input type="hidden" name="vue" value={vue} />
          <label className="flex flex-col text-sm">
            Jour
            <input
              type="date"
              name="jour"
              defaultValue={jour}
              max={fin}
              className="h-10 rounded-xl border border-bordure bg-surface px-3"
            />
          </label>
          <Bouton type="submit" variante="secondaire">
            Afficher
          </Bouton>
        </form>
        {ventes.length === 0 ? (
          <p className="mt-3 text-sm text-texte-doux">Aucune vente ce jour-là.</p>
        ) : (
          <div className="mt-4">
            <Tableau aria-label="Ventes du jour">
              <thead>
                <tr>
                  <EnTete>Heure</EnTete>
                  <EnTete>Code</EnTete>
                  <EnTete>Commande</EnTete>
                  <EnTete>Ticket</EnTete>
                  <EnTete>Moyen</EnTete>
                  <EnTete>Par</EnTete>
                  <EnTete>Montant</EnTete>
                </tr>
              </thead>
              <tbody>
                {ventes.map((v) => (
                  <tr key={v.id}>
                    <Cellule>{formaterHeure(v.le, restaurant.fuseauHoraire)}</Cellule>
                    <Cellule className="font-mono">{v.code}</Cellule>
                    <Cellule>{v.commande ? `n° ${v.commande}` : "—"}</Cellule>
                    <Cellule>{v.ticket ? `n° ${v.ticket}` : "—"}</Cellule>
                    <Cellule>{v.moyen}</Cellule>
                    <Cellule>{v.par ?? "—"}</Cellule>
                    <Cellule className={v.annulation ? "text-danger" : "font-semibold"}>
                      {montant(v.montant)}
                    </Cellule>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          </div>
        )}
      </Carte>
    </>
  );
}
