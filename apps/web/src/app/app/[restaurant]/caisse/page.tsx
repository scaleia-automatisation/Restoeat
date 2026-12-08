import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import { Carte, Cellule, DescriptionCarte, EnTete, Tableau, TitreCarte } from "@/components/ui";
import { commandesAEncaisser, totauxCaisseJour } from "@/modules/caisse/requetes";
import { LIBELLES_MODES, type ModeCommande } from "@/modules/commandes/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Caisse" };

export default async function PageCaisse({ params }: { params: Promise<{ restaurant: string }> }) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "encaissements.enregistrer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [aEncaisser, totaux] = await Promise.all([
    commandesAEncaisser(restaurant.id),
    totauxCaisseJour(restaurant.id),
  ]);
  const devise = restaurant.devise;
  const totalJour = totaux.reduce((somme, ligne) => somme + ligne.total, 0);

  return (
    <>
      <h1 className="text-2xl font-bold">Caisse</h1>
      <Carte>
        <TitreCarte>À encaisser</TitreCarte>
        <DescriptionCarte>Commandes du jour avec un reste à payer.</DescriptionCarte>
        {aEncaisser.length === 0 ? (
          <p className="mt-3 text-texte-doux">Tout est encaissé.</p>
        ) : (
          <div className="mt-4">
            <Tableau aria-label="Commandes à encaisser">
              <thead>
                <tr>
                  <EnTete>N°</EnTete>
                  <EnTete>Mode</EnTete>
                  <EnTete>Client</EnTete>
                  <EnTete>Total</EnTete>
                  <EnTete>Reste à payer</EnTete>
                </tr>
              </thead>
              <tbody>
                {aEncaisser.map((commande) => (
                  <tr key={commande.id}>
                    <Cellule>
                      <Link
                        href={`/app/${slug}/commandes/${commande.id}`}
                        className="font-bold text-marque hover:underline"
                        aria-label={`Encaisser la commande ${commande.numero}`}
                      >
                        {commande.numero}
                      </Link>
                    </Cellule>
                    <Cellule>
                      {LIBELLES_MODES[commande.mode as ModeCommande]}
                      {commande.emplacement ? ` · ${commande.emplacement}` : ""}
                    </Cellule>
                    <Cellule>{commande.prenomClient ?? "—"}</Cellule>
                    <Cellule>{formaterMontant(commande.total, devise)}</Cellule>
                    <Cellule className="font-semibold">
                      {formaterMontant(commande.reste, devise)}
                    </Cellule>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          </div>
        )}
      </Carte>
      <Carte>
        <TitreCarte>Encaissements déclarés aujourd&apos;hui</TitreCarte>
        <dl className="mt-3 flex flex-col gap-1 text-sm" aria-label="Totaux par moyen de paiement">
          {totaux.map((ligne) => (
            <div key={ligne.moyen_id} className="flex justify-between">
              <dt>
                {ligne.libelle} <span className="text-texte-doux">({ligne.nombre})</span>
              </dt>
              <dd className="font-medium">{formaterMontant(ligne.total, devise)}</dd>
            </div>
          ))}
          <div className="mt-2 flex justify-between border-t border-bordure pt-2 text-base font-bold">
            <dt>Total</dt>
            <dd>{formaterMontant(totalJour, devise)}</dd>
          </div>
        </dl>
      </Carte>
    </>
  );
}
