import type { Metadata } from "next";
import Link from "next/link";
import { Badge, BadgePremium, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { FormulaireAuto } from "@/modules/catalogue/composants/formulaire-auto";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import {
  ajouterChevalets,
  ajouterTable,
  basculerChevalet,
  basculerTable,
  reglerChoixSalle,
  supprimerChevalet,
  supprimerTable,
} from "@/modules/salle/actions";
import { BoutonLibererTable } from "@/modules/salle/composants/bouton-liberer-table";
import { salleRestaurant } from "@/modules/salle/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";
import { optionsNombre, suite } from "@/lib/options-nombre";

export const metadata: Metadata = { title: "Tables et chevalets" };

export default async function PageTables({ params }: { params: Promise<{ restaurant: string }> }) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "parametres.modifier");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const fonctionnalites = await fonctionnalitesRestaurant(restaurant.id);
  const premium =
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "tables_chevalets")?.active ??
    false;

  if (!premium) {
    return (
      <>
        <h1 className="text-2xl font-bold">Tables et chevalets</h1>
        <Carte>
          <TitreCarte className="flex items-center gap-2">
            Réservé à la formule Premium <BadgePremium />
          </TitreCarte>
          <DescriptionCarte>
            Créez vos tables et vos chevalets numérotés, choisissez-les à la prise de commande sur
            place et suivez les tables libres et occupées. Chaque table aura aussi son QR code de
            commande.
          </DescriptionCarte>
          {(permissions as string[]).includes("abonnement.gerer") ? (
            <Link
              href={`/app/${slug}/abonnement`}
              className="mt-4 inline-block font-medium text-marque hover:underline"
            >
              Voir les formules →
            </Link>
          ) : null}
        </Carte>
      </>
    );
  }

  const { tables, chevalets, plan, tablesActives, chevaletsActifs } = await salleRestaurant(
    restaurant.id,
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Tables et chevalets</h1>
        <Link
          href={`/app/${slug}/tables/qr-codes`}
          className="rounded-xl border border-bordure px-3 py-2 text-sm font-medium hover:bg-surface-relief"
        >
          QR codes à imprimer
        </Link>
      </div>

      <Carte>
        <TitreCarte>À la prise de commande</TitreCarte>
        <DescriptionCarte>
          Le choix n&apos;est proposé que pour les commandes sur place.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireAuto
            action={reglerChoixSalle.bind(null, restaurant.id)}
            nom="Choix à la prise de commande"
            champs={[
              {
                type: "case",
                name: "tablesActives",
                libelle: "Demander la table",
                defaut: tablesActives,
              },
              {
                type: "case",
                name: "chevaletsActifs",
                libelle: "Demander le chevalet",
                defaut: chevaletsActifs,
              },
            ]}
          />
        </div>
      </Carte>

      <Carte>
        <TitreCarte>Plan des tables</TitreCarte>
        <DescriptionCarte>
          Une table est occupée tant qu&apos;elle a une commande en cours. Les clients sont partis ?
          Touchez « Libérer la table ».
        </DescriptionCarte>
        {plan.length === 0 ? (
          <p className="mt-3 text-sm text-texte-doux">Aucune table active.</p>
        ) : (
          <ul
            className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6"
            aria-label="Plan des tables"
          >
            {plan.map((table) => (
              <li
                key={table.id}
                className={cn(
                  "flex flex-col gap-1 rounded-xl border p-3",
                  table.occupee ? "border-alerte bg-alerte-doux" : "border-succes bg-succes-doux",
                )}
              >
                <span className="text-lg font-bold">{table.nom}</span>
                <span className="text-xs text-texte-doux">
                  {table.places} places{table.zone ? ` · ${table.zone}` : ""}
                </span>
                <span className="text-sm font-medium">{table.occupee ? "Occupée" : "Libre"}</span>
                {table.occupee ? (
                  <BoutonLibererTable
                    restaurantId={restaurant.id}
                    slug={slug}
                    table={{ id: table.id, nom: table.nom }}
                    commandes={table.commandes}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Carte>

      <Carte>
        <TitreCarte>Tables</TitreCarte>
        {tables.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Tables">
            {tables.map((table) => (
              <li key={table.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="flex items-center gap-2">
                  <span className="font-medium">{table.nom}</span>
                  <span className="text-sm text-texte-doux">
                    {table.places} places{table.zone ? ` · ${table.zone}` : ""}
                  </span>
                  {table.actif ? null : <Badge>Désactivée</Badge>}
                </span>
                <span className="flex gap-2">
                  <form action={basculerTable.bind(null, restaurant.id, table.id, !table.actif)}>
                    <Bouton
                      type="submit"
                      variante="secondaire"
                      aria-label={`${table.actif ? "Désactiver" : "Activer"} la table ${table.nom}`}
                    >
                      {table.actif ? "Désactiver" : "Activer"}
                    </Bouton>
                  </form>
                  <form action={supprimerTable.bind(null, restaurant.id, table.id)}>
                    <Bouton
                      type="submit"
                      variante="secondaire"
                      aria-label={`Supprimer la table ${table.nom}`}
                    >
                      Supprimer
                    </Bouton>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <FormulaireSimple
            action={ajouterTable.bind(null, restaurant.id)}
            nom="Nouvelle table"
            libelleBouton="Ajouter la table"
            champs={[
              { type: "texte", name: "nom", libelle: "Nom de la table" },
              {
                type: "liste",
                name: "places",
                libelle: "Places",
                options: optionsNombre([...suite(1, 20), 25, 30, 40, 50], String),
                defaut: "4",
              },
              { type: "texte", name: "zone", libelle: "Zone (facultatif)" },
            ]}
          />
        </div>
      </Carte>

      <Carte>
        <TitreCarte>Chevalets</TitreCarte>
        <DescriptionCarte>
          Le client emporte un chevalet numéroté ; le serveur le retrouve pour apporter la commande.
          Touchez un numéro pour l&apos;activer ou le désactiver.
        </DescriptionCarte>
        {chevalets.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2" aria-label="Chevalets">
            {chevalets.map((chevalet) => (
              <li key={chevalet.id} className="flex items-center rounded-full bg-surface-relief">
                <form
                  action={basculerChevalet.bind(null, restaurant.id, chevalet.id, !chevalet.actif)}
                >
                  <button
                    type="submit"
                    className={cn(
                      "px-3 py-1 font-semibold",
                      chevalet.actif ? "" : "text-texte-doux line-through",
                    )}
                    aria-label={`${chevalet.actif ? "Désactiver" : "Activer"} le chevalet ${chevalet.numero}`}
                  >
                    {chevalet.numero}
                  </button>
                </form>
                <form action={supprimerChevalet.bind(null, restaurant.id, chevalet.id)}>
                  <button
                    type="submit"
                    className="pr-3 text-texte-doux hover:text-danger"
                    aria-label={`Supprimer le chevalet ${chevalet.numero}`}
                  >
                    ×
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <FormulaireSimple
            action={ajouterChevalets.bind(null, restaurant.id)}
            nom="Nouveaux chevalets"
            libelleBouton="Ajouter les chevalets"
            champs={[
              {
                type: "texte",
                name: "de",
                libelle: "Du numéro",
                inputMode: "numeric",
                defaut: "1",
              },
              {
                type: "texte",
                name: "a",
                libelle: "Au numéro",
                inputMode: "numeric",
                defaut: "10",
              },
            ]}
          />
        </div>
      </Carte>
    </>
  );
}
