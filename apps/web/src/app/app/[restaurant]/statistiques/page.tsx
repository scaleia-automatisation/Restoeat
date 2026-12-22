import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import {
  Alerte,
  BadgePremium,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { LIBELLES_MODES, type ModeCommande } from "@/modules/commandes/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";
import { ChoixPeriode } from "@/modules/statistiques/composants/choix-periode";
import { LIBELLES_ORIGINES } from "@/modules/statistiques/libelles";
import { bornesPeriode } from "@/modules/statistiques/periodes";
import { journeeEnCours, statistiquesRestaurant } from "@/modules/statistiques/requetes";

export const metadata: Metadata = { title: "Statistiques" };

function Indicateur({ libelle, valeur }: { libelle: string; valeur: string }) {
  return (
    <Carte>
      <dt className="text-sm text-texte-doux">{libelle}</dt>
      <dd className="text-2xl font-bold">{valeur}</dd>
    </Carte>
  );
}

function Classement({
  titre,
  lignes,
  montant,
}: {
  titre: string;
  lignes: { nom: string; quantite: number; montant: number }[];
  montant: (valeur: number) => string;
}) {
  return (
    <Carte>
      <TitreCarte>{titre}</TitreCarte>
      {lignes.length === 0 ? (
        <p className="mt-2 text-sm text-texte-doux">Aucune vente sur la période.</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-1 text-sm" aria-label={titre}>
          {lignes.map((ligne) => (
            <li key={ligne.nom} className="flex justify-between gap-3">
              <span>
                {ligne.nom} <span className="text-texte-doux">× {ligne.quantite}</span>
              </span>
              <span className="font-medium">{montant(ligne.montant)}</span>
            </li>
          ))}
        </ol>
      )}
    </Carte>
  );
}

/** Statistiques (R19) : essentielles pour tous, avancées et export CSV en Premium. */
export default async function PageStatistiques({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ periode?: string; du?: string; au?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "statistiques.voir");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const { periode: demandee, du, au } = await searchParams;
  const aujourdhui = await journeeEnCours(restaurant.id);
  const { periode, debut, fin } = bornesPeriode(demandee, aujourdhui, du, au);
  const stats = await statistiquesRestaurant(restaurant.id, debut, fin);
  const montant = (valeur: number) => formaterMontant(valeur, restaurant.devise);
  const base = `/app/${slug}/statistiques`;

  return (
    <>
      <h1 className="text-2xl font-bold">Statistiques</h1>
      <Carte>
        <ChoixPeriode
          base={base}
          periode={periode}
          debut={debut}
          fin={fin}
          personnalisee={stats?.avancees ?? false}
        />
        <p className="mt-3 text-sm text-texte-doux">
          Du {debut} au {fin} (journées de service). Commandes annulées exclues.
        </p>
      </Carte>

      {!stats ? (
        <Alerte ton="danger">Statistiques indisponibles. Réessayez.</Alerte>
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-3" aria-label="Indicateurs">
            <Indicateur libelle="Chiffre d'affaires" valeur={montant(stats.chiffre_affaires)} />
            <Indicateur libelle="Commandes" valeur={String(stats.commandes)} />
            <Indicateur libelle="Panier moyen" valeur={montant(stats.panier_moyen)} />
          </dl>

          <div className="grid gap-4 md:grid-cols-2">
            <Classement
              titre="Produits les plus vendus"
              lignes={stats.meilleurs_produits}
              montant={montant}
            />
            <Carte>
              <TitreCarte>Modes et origines</TitreCarte>
              <ul className="mt-3 flex flex-col gap-1 text-sm" aria-label="Modes de commande">
                {stats.modes.map((m) => (
                  <li key={m.mode} className="flex justify-between gap-3">
                    <span>
                      {LIBELLES_MODES[m.mode as ModeCommande]}{" "}
                      <span className="text-texte-doux">({m.commandes})</span>
                    </span>
                    <span className="font-medium">{montant(m.montant)}</span>
                  </li>
                ))}
              </ul>
              <ul className="mt-3 flex flex-col gap-1 text-sm" aria-label="Origines">
                {stats.origines.map((o) => (
                  <li key={o.origine} className="flex justify-between gap-3">
                    <span>
                      {LIBELLES_ORIGINES[o.origine] ?? o.origine}{" "}
                      <span className="text-texte-doux">({o.commandes})</span>
                    </span>
                    <span className="font-medium">{montant(o.montant)}</span>
                  </li>
                ))}
              </ul>
            </Carte>
          </div>

          {stats.avancees ? (
            <>
              <dl className="grid gap-3 sm:grid-cols-4" aria-label="Indicateurs avancés">
                <Indicateur
                  libelle="Reste à encaisser"
                  valeur={montant(stats.reste_a_encaisser ?? 0)}
                />
                <Indicateur
                  libelle="Paiements partiels"
                  valeur={String(stats.paiements_partiels ?? 0)}
                />
                <Indicateur
                  libelle="Commandes annulées"
                  valeur={`${stats.annulees?.commandes ?? 0} · ${montant(stats.annulees?.montant ?? 0)}`}
                />
                <Indicateur
                  libelle="Préparation moyenne"
                  valeur={
                    stats.temps_preparation_minutes == null
                      ? "—"
                      : `${stats.temps_preparation_minutes} min`
                  }
                />
              </dl>
              <div className="grid gap-4 md:grid-cols-2">
                <Classement
                  titre="Produits les moins vendus"
                  lignes={stats.moins_vendus ?? []}
                  montant={montant}
                />
                <Carte>
                  <TitreCarte>Moyens de paiement</TitreCarte>
                  <DescriptionCarte>
                    Encaissements déclarés par le personnel, pas des transactions bancaires
                    vérifiées.
                  </DescriptionCarte>
                  <ul className="mt-3 flex flex-col gap-1 text-sm" aria-label="Moyens de paiement">
                    {(stats.moyens_paiement ?? []).map((m) => (
                      <li key={m.moyen} className="flex justify-between gap-3">
                        <span>
                          {m.moyen} <span className="text-texte-doux">({m.operations})</span>
                        </span>
                        <span className="font-medium">{montant(m.montant)}</span>
                      </li>
                    ))}
                  </ul>
                </Carte>
              </div>
              {(stats.par_jour ?? []).length > 1 ? (
                <Tableau aria-label="Jour par jour">
                  <thead>
                    <tr>
                      <EnTete>Journée</EnTete>
                      <EnTete className="text-right">Commandes</EnTete>
                      <EnTete className="text-right">Chiffre d&apos;affaires</EnTete>
                    </tr>
                  </thead>
                  <tbody>
                    {(stats.par_jour ?? []).map((jour) => (
                      <tr key={jour.jour}>
                        <Cellule>{jour.jour}</Cellule>
                        <Cellule className="text-right">{jour.commandes}</Cellule>
                        <Cellule className="text-right">{montant(jour.chiffre_affaires)}</Cellule>
                      </tr>
                    ))}
                  </tbody>
                </Tableau>
              ) : null}
              <a
                href={`${base}/export?du=${debut}&au=${fin}`}
                className="self-start rounded-xl border border-bordure px-3 py-2 text-sm font-medium hover:bg-surface-relief"
              >
                Exporter les commandes (CSV)
              </a>
            </>
          ) : (
            <Carte>
              <TitreCarte className="flex items-center gap-2">
                Statistiques avancées <BadgePremium />
              </TitreCarte>
              <DescriptionCarte>
                Période personnalisée, produits les moins vendus, moyens de paiement, reste à
                encaisser, temps de préparation, annulations, détail jour par jour et export CSV.
              </DescriptionCarte>
              <Link
                href={`/app/${slug}/abonnement`}
                className="mt-3 inline-block text-sm font-medium text-marque hover:underline"
              >
                Voir les formules →
              </Link>
            </Carte>
          )}
        </>
      )}
    </>
  );
}
