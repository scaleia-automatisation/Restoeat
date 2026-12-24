import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formaterMontant } from "@restoeat/shared";
import { Alerte, Carte } from "@/components/ui";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { lirePaiements } from "@/modules/caisse/paiements";
import { ChoixPeriodeHistorique } from "@/modules/commandes/composants/choix-periode-historique";
import {
  ListeCommandes,
  ListeJours,
  nombreAnnulees,
  nombreCommandes,
} from "@/modules/commandes/composants/listes-historique";
import { JOURS_MAX, libelleTranche, periodeHistorique } from "@/modules/commandes/historique";
import { commandesDuJourService, historiquePeriode } from "@/modules/commandes/requetes-historique";
import { exigerContexte } from "@/modules/restaurants/requetes";
import { journeeEnCours } from "@/modules/statistiques/requetes";

export const metadata: Metadata = { title: "Historique des commandes" };

function Chiffre({
  libelle,
  valeur,
  detail,
  children,
}: {
  libelle: string;
  valeur: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <Carte className="p-4">
      <dt className="text-sm text-texte-doux">{libelle}</dt>
      <dd className="text-xl font-bold sm:text-2xl">{valeur}</dd>
      {detail ? <dd className="text-sm text-texte-doux">{detail}</dd> : null}
      {children}
    </Carte>
  );
}

function LigneDetail({
  libelle,
  valeur,
  classe,
}: {
  libelle: string;
  valeur: string;
  classe: string;
}) {
  return (
    <dd className="flex flex-wrap justify-between gap-x-2 text-sm">
      <span className="text-texte-doux">{libelle}</span>
      <span className={`whitespace-nowrap font-semibold ${classe}`}>{valeur}</span>
    </dd>
  );
}

function Fleche({ adresse, sens }: { adresse: string | null; sens: "avant" | "apres" }) {
  const Icone = sens === "avant" ? ChevronLeft : ChevronRight;
  if (!adresse) return <span aria-hidden className="size-12 shrink-0" />;
  return (
    <Link
      href={adresse}
      aria-label={sens === "avant" ? "Période précédente" : "Période suivante"}
      className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-bordure bg-surface hover:bg-surface-relief"
    >
      <Icone aria-hidden className="size-6" />
    </Link>
  );
}

/** Historique des commandes (R8.12) : jour par jour, avec les chiffres de la période en haut. */
export default async function PageHistoriqueCommandes({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ vue?: string; jour?: string; du?: string; au?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "commandes.creer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [demande, aujourdhui] = await Promise.all([searchParams, journeeEnCours(restaurant.id)]);
  const periode = periodeHistorique(demande, aujourdhui);
  const unJour = periode.debut === periode.fin;
  const [historique, commandes] = await Promise.all([
    historiquePeriode(restaurant.id, periode.debut, periode.fin),
    unJour ? commandesDuJourService(restaurant.id, periode.debut) : null,
  ]);
  const paiements = commandes?.length
    ? await lirePaiements(await creerClientServeur(), commandes)
    : {};
  const base = `/app/${slug}/commandes/historique`;
  const montant = (valeur: number | null) => formaterMontant(valeur ?? 0, restaurant.devise);
  const vide = historique && historique.commandes + historique.annulees === 0;

  return (
    <>
      <Link
        href={`/app/${slug}/commandes`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Commandes du jour
      </Link>
      <h1 className="text-2xl font-bold">Historique des commandes</h1>
      <ChoixPeriodeHistorique base={base} periode={periode} aujourdhui={aujourdhui} />

      <div className="flex items-center justify-between gap-3">
        <Fleche adresse={periode.precedente && `${base}?${periode.precedente}`} sens="avant" />
        <h2 className="text-center text-lg font-semibold first-letter:uppercase">
          {periode.libelle}
        </h2>
        <Fleche adresse={periode.suivante && `${base}?${periode.suivante}`} sens="apres" />
      </div>
      {periode.raccourcie ? (
        <Alerte ton="info">
          La période est limitée à {JOURS_MAX} jours : seuls les derniers sont affichés.
        </Alerte>
      ) : null}

      {!historique || (unJour && !commandes) ? (
        <Alerte ton="danger">Historique indisponible. Réessayez.</Alerte>
      ) : (
        <>
          <dl
            aria-label="Chiffres de la période"
            className={`grid grid-cols-2 gap-3 ${historique.montants_visibles ? "lg:grid-cols-4" : ""}`}
          >
            {historique.montants_visibles ? (
              <Chiffre libelle="Chiffre d'affaires" valeur={montant(historique.chiffre_affaires)}>
                <LigneDetail
                  libelle="Payé"
                  valeur={montant(historique.paye)}
                  classe="text-succes"
                />
                <LigneDetail
                  libelle="Non payé"
                  valeur={montant(historique.non_paye)}
                  classe={historique.non_paye ? "text-danger" : ""}
                />
                {historique.rembourse ? (
                  <LigneDetail
                    libelle="Remboursé"
                    valeur={montant(historique.rembourse)}
                    classe=""
                  />
                ) : null}
              </Chiffre>
            ) : null}
            <Chiffre
              libelle="Commandes"
              valeur={String(historique.commandes)}
              detail={historique.annulees ? `+ ${nombreAnnulees(historique.annulees)}` : undefined}
            />
            {historique.montants_visibles ? (
              <Chiffre libelle="Panier moyen" valeur={montant(historique.panier_moyen)} />
            ) : null}
            <Chiffre
              libelle="Heures les plus chargées"
              valeur={historique.tranche ? libelleTranche(historique.tranche.heure) : "—"}
              detail={
                historique.tranche ? nombreCommandes(historique.tranche.commandes) : undefined
              }
            />
          </dl>
          {paiements ? null : (
            <Alerte ton="danger">Le détail des paiements n&apos;a pas pu être chargé.</Alerte>
          )}
          {vide ? (
            <Carte>
              <p className="text-texte-doux">Aucune commande sur cette période.</p>
            </Carte>
          ) : unJour ? (
            <ListeCommandes
              slug={slug}
              commandes={commandes ?? []}
              paiements={paiements ?? {}}
              devise={restaurant.devise}
              fuseau={restaurant.fuseauHoraire}
            />
          ) : (
            <ListeJours
              base={base}
              jours={historique.jours}
              devise={restaurant.devise}
              aujourdhui={aujourdhui}
            />
          )}
        </>
      )}
    </>
  );
}
