import Link from "next/link";
import {
  blocsEnTexte,
  DOCUMENTS_IMPRESSION,
  rendreDocument,
  STATUTS_IMPRESSION,
  type ContenuImpression,
} from "@restoeat/shared";
import { Alerte, Badge, Bouton, Carte, Champ, DescriptionCarte, TitreCarte } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  bornesJournee,
  decalerJour,
  formaterDateHeure,
  formaterHeure,
  journeeDeService,
  jourLocal,
} from "@/lib/dates";
import { FlechePeriode } from "@/modules/commandes/composants/fleche-periode";
import { jourEnLettres, periodeHistorique } from "@/modules/commandes/historique";
import { reimprimerTravail, resoudreTravail } from "@/modules/impression/actions";
import { BoutonAction } from "@/modules/impression/composants/bouton-action";
import {
  impressionsAVerifier,
  travauxDuJour,
  type Imprimante,
  type StatutImpression,
  type TravailImpression,
} from "@/modules/impression/requetes";
import { PaginationListe } from "@/modules/marketplace/composants/pagination-liste";
import type { RestaurantDetail } from "@/modules/restaurants/requetes";
import { journeeEnCours } from "@/modules/statistiques/requetes";

const TON_STATUT: Record<StatutImpression, "neutre" | "info" | "succes" | "alerte" | "danger"> = {
  en_attente: "info",
  reserve: "info",
  imprime: "succes",
  erreur: "danger",
  a_verifier: "alerte",
  annule: "neutre",
};

/** Les impressions à vérifier d'un autre jour sont signalées pendant ce nombre de jours. */
const JOURS_A_VERIFIER = 7;

const ANCRE = "historique-impressions";

/** Historique des impressions, une journée à la fois (R15.7). */
export async function HistoriqueImpressions({
  restaurant,
  base,
  imprimantes,
  jour: jourDemande,
  page: pageDemandee,
}: {
  restaurant: Pick<RestaurantDetail, "id" | "fuseauHoraire" | "heureDebutJournee">;
  base: string;
  imprimantes: Imprimante[];
  jour?: string;
  page?: string;
}) {
  const { fuseauHoraire: fuseau, heureDebutJournee: heureDebut } = restaurant;
  const aujourdhui = await journeeEnCours(restaurant.id);
  const periode = periodeHistorique({ jour: jourDemande }, aujourdhui);
  const jour = periode.debut;
  const bornes = bornesJournee(jour, heureDebut, fuseau);
  const depuis = bornesJournee(decalerJour(aujourdhui, -JOURS_A_VERIFIER), heureDebut, fuseau);
  const [historique, datesAVerifier] = await Promise.all([
    bornes ? travauxDuJour(restaurant.id, bornes, pageDemandee ?? "") : null,
    depuis ? impressionsAVerifier(restaurant.id, depuis.debut) : [],
  ]);

  const adresse = (parametres: string) => `${base}?${parametres}#${ANCRE}`;
  const aVerifier = new Map<string, number>();
  for (const date of datesAVerifier) {
    const journee = journeeDeService(date, heureDebut, fuseau);
    aVerifier.set(journee, (aVerifier.get(journee) ?? 0) + 1);
  }
  const raccourcis = [
    { libelle: "Aujourd'hui", valeur: aujourdhui },
    { libelle: "Hier", valeur: decalerJour(aujourdhui, -1) },
    { libelle: "Avant-hier", valeur: decalerJour(aujourdhui, -2) },
  ];

  return (
    <Carte id={ANCRE} className="scroll-mt-24">
      <TitreCarte>Historique des impressions</TitreCarte>
      <DescriptionCarte>
        Choisissez un jour pour retrouver ses tickets et les réimprimer. Chaque document a un
        identifiant unique : il n&apos;est jamais imprimé deux fois par erreur. Une réimpression
        porte la mention « DUPLICATA ».
      </DescriptionCarte>

      <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-4">
        <nav aria-label="Jour des impressions" className="grid w-full grid-cols-3 gap-2 sm:w-auto">
          {raccourcis.map(({ libelle, valeur }) => (
            <Link
              key={valeur}
              href={adresse(`jour=${valeur}`)}
              aria-current={jour === valeur ? "page" : undefined}
              className={cn(
                "flex h-12 items-center justify-center rounded-xl border px-2 text-sm font-semibold sm:px-5 sm:text-base",
                jour === valeur
                  ? "border-marque bg-marque text-sur-marque"
                  : "border-bordure bg-surface hover:bg-surface-relief",
              )}
            >
              {libelle}
            </Link>
          ))}
        </nav>
        <form
          key={jour}
          action={`${base}#${ANCRE}`}
          aria-label="Choisir le jour des impressions"
          className="flex items-end gap-2"
        >
          <Champ
            libelle="Choisir une date"
            name="jour"
            type="date"
            required
            max={aujourdhui}
            defaultValue={jour}
          />
          <Bouton type="submit" variante="secondaire">
            Voir
          </Bouton>
        </form>
      </div>

      {[...aVerifier]
        .filter(([journee]) => journee !== jour)
        .map(([journee, nombre]) => (
          <Alerte key={journee} ton="alerte" className="mt-4">
            {nombre} impression{nombre > 1 ? "s" : ""} à vérifier le {jourEnLettres(journee)}.{" "}
            <Link href={adresse(`jour=${journee}`)} className="font-semibold underline">
              Voir ce jour
            </Link>
          </Alerte>
        ))}

      <div className="mt-4 flex items-center justify-between gap-3">
        <FlechePeriode
          adresse={periode.precedente && adresse(periode.precedente)}
          sens="avant"
          libelle="Jour précédent"
        />
        <div className="text-center">
          <h3 className="text-lg font-semibold first-letter:uppercase">{periode.libelle}</h3>
          {historique ? (
            <p className="text-sm text-texte-doux">
              {historique.total} impression{historique.total > 1 ? "s" : ""}
              {aVerifier.has(jour) ? ` · ${aVerifier.get(jour)} à vérifier` : ""}
            </p>
          ) : null}
        </div>
        <FlechePeriode
          adresse={periode.suivante && adresse(periode.suivante)}
          sens="apres"
          libelle="Jour suivant"
        />
      </div>

      {!historique ? (
        <Alerte ton="danger" className="mt-4">
          Historique indisponible. Réessayez.
        </Alerte>
      ) : historique.total === 0 ? (
        <p className="mt-4 text-center text-texte-doux">Aucune impression ce jour-là.</p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-bordure" aria-label="Historique des impressions">
            {historique.travaux.map((travail) => (
              <LigneImpression
                key={travail.id}
                restaurantId={restaurant.id}
                travail={travail}
                imprimante={imprimantes.find((i) => i.id === travail.imprimante_id)}
                quand={
                  // Après minuit, un ticket peut appartenir à la journée de la veille.
                  jourLocal(fuseau, Date.parse(travail.cree_le)) === jour
                    ? formaterHeure(travail.cree_le, fuseau)
                    : formaterDateHeure(travail.cree_le, fuseau)
                }
                jourPasse={jour !== aujourdhui}
              />
            ))}
          </ul>
          <div className="mt-4">
            <PaginationListe
              page={historique.page}
              pages={historique.pages}
              lien={(numero) => adresse(`jour=${jour}&page=${numero}`)}
            />
          </div>
        </>
      )}
    </Carte>
  );
}

function LigneImpression({
  restaurantId,
  travail,
  imprimante,
  quand,
  jourPasse,
}: {
  restaurantId: string;
  travail: TravailImpression;
  imprimante?: Imprimante;
  quand: string;
  jourPasse: boolean;
}) {
  const largeur = imprimante?.usage === "etiquette" ? 58 : (imprimante?.largeur_mm ?? 80);
  const libelle = `${DOCUMENTS_IMPRESSION[travail.document]}${travail.numero ? ` n° ${travail.numero}` : ""}`;
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex flex-col">
          <span className="flex flex-wrap items-center gap-2 font-medium">
            {libelle}
            <Badge ton={TON_STATUT[travail.statut]}>{STATUTS_IMPRESSION[travail.statut]}</Badge>
            {travail.duplicata ? <Badge>Duplicata</Badge> : null}
          </span>
          <span className="text-sm text-texte-doux">
            {imprimante?.nom ?? "?"} · {quand}
            {travail.derniere_erreur ? ` · ${travail.derniere_erreur}` : ""}
          </span>
        </span>
        <span className="flex flex-wrap gap-2">
          {travail.statut === "a_verifier" || travail.statut === "erreur" ? (
            <>
              <form action={resoudreTravail.bind(null, restaurantId, travail.id, true)}>
                <Bouton
                  type="submit"
                  variante="secondaire"
                  aria-label={`${libelle} : le ticket est sorti`}
                >
                  Il est sorti
                </Bouton>
              </form>
              <form action={resoudreTravail.bind(null, restaurantId, travail.id, false)}>
                <Bouton type="submit" variante="secondaire" aria-label={`${libelle} : abandonner`}>
                  Abandonner
                </Bouton>
              </form>
            </>
          ) : null}
          <BoutonAction
            action={reimprimerTravail.bind(null, restaurantId, travail.id, jourPasse)}
            libelle="Réimprimer"
            nom={`Réimprimer : ${libelle}`}
          />
        </span>
      </div>
      <details>
        <summary className="cursor-pointer text-sm text-marque">Aperçu</summary>
        <pre className="mt-2 w-fit max-w-full overflow-x-auto rounded-lg border border-bordure bg-white p-3 font-mono text-xs text-black">
          {blocsEnTexte(
            rendreDocument(travail.contenu as ContenuImpression, {
              largeurMm: largeur,
              duplicata: travail.duplicata,
            }),
            largeur,
          )}
        </pre>
      </details>
    </li>
  );
}
