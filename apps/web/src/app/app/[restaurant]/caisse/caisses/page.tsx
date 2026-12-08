import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant, lienWhatsapp } from "@restoeat/shared";
import {
  Badge,
  Bouton,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { formaterHeure } from "@/lib/dates";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { BoutonAction } from "@/modules/impression/composants/bouton-action";
import { ajouterCaisse, basculerCaisse, envoyerChiffreEmail } from "@/modules/caisses/actions";
import { texteDuJour } from "@/modules/caisses/rapport";
import { caissesRestaurant, responsablesRestaurant } from "@/modules/caisses/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Caisses et caisse globale" };

export default async function PageCaisses({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ jour?: string }>;
}) {
  const { restaurant: slug } = await params;
  const { jour: jourDemande } = await searchParams;
  const contexte = await exigerContexte(slug, "caisse.cloturer");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const jour = jourDemande && /^\d{4}-\d{2}-\d{2}$/.test(jourDemande) ? jourDemande : null;
  const [caisses, responsables, rapport] = await Promise.all([
    caissesRestaurant(restaurant.id),
    responsablesRestaurant(restaurant.id),
    texteDuJour(restaurant.id, jour, null),
  ]);
  const devise = restaurant.devise;
  const montant = (valeur: number) => formaterMontant(valeur, devise);
  const globale = rapport?.globale;
  const destinataires = responsables.filter((r) => r.actif);

  return (
    <>
      <Link
        href={`/app/${slug}/caisse`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Caisse
      </Link>
      <h1 className="text-2xl font-bold">Caisses et caisse globale</h1>

      {globale ? (
        <Carte>
          <TitreCarte>Caisse globale du {globale.jour.split("-").reverse().join("/")}</TitreCarte>
          <DescriptionCarte>
            Toutes les caisses de la journée réunies. Les écarts viennent des clôtures de chaque
            employé.
          </DescriptionCarte>
          <form className="mt-3 flex items-end gap-2" method="get">
            <label className="flex flex-col text-sm">
              Jour
              <input
                type="date"
                name="jour"
                defaultValue={globale.jour}
                className="h-10 rounded-xl border border-bordure bg-surface px-3"
              />
            </label>
            <Bouton type="submit" variante="secondaire">
              Afficher
            </Bouton>
          </form>
          <p className="mt-4 text-3xl font-bold" data-testid="total-global">
            {montant(globale.total)}
          </p>
          <p className="text-sm text-texte-doux">
            {globale.commandes} commande{globale.commandes > 1 ? "s" : ""}
            {globale.impayees > 0 ? ` · ${globale.impayees} non payée(s)` : ""}
          </p>
          {globale.moyens.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-3 text-sm" aria-label="Par moyen de paiement">
              {globale.moyens.map((m) => (
                <li key={m.libelle} className="rounded-xl bg-surface-relief px-3 py-2">
                  {m.libelle} : <strong>{montant(m.total)}</strong>
                </li>
              ))}
            </ul>
          ) : null}
          {globale.sessions.length > 0 ? (
            <div className="mt-4">
              <Tableau aria-label="Sessions de caisse">
                <thead>
                  <tr>
                    <EnTete>Caisse</EnTete>
                    <EnTete>Employé</EnTete>
                    <EnTete>Horaires</EnTete>
                    <EnTete>Encaissé</EnTete>
                    <EnTete>Écart</EnTete>
                  </tr>
                </thead>
                <tbody>
                  {globale.sessions.map((s) => (
                    <tr key={s.id}>
                      <Cellule>
                        <Link
                          href={`/app/${slug}/caisse/sessions/${s.id}`}
                          className="font-medium text-marque hover:underline"
                        >
                          {s.caisse}
                        </Link>
                      </Cellule>
                      <Cellule>{s.employe}</Cellule>
                      <Cellule>
                        {formaterHeure(s.ouverte_le, restaurant.fuseauHoraire)} –{" "}
                        {s.fermee_le
                          ? formaterHeure(s.fermee_le, restaurant.fuseauHoraire)
                          : "en cours"}
                      </Cellule>
                      <Cellule>{montant(s.total)}</Cellule>
                      <Cellule>
                        {s.ecart === null ? (
                          <Badge ton="alerte">Ouverte</Badge>
                        ) : s.ecart === 0 ? (
                          <Badge ton="succes">Aucun</Badge>
                        ) : (
                          <Badge ton="danger">
                            {s.ecart > 0 ? "+" : ""}
                            {montant(s.ecart)}
                          </Badge>
                        )}
                        {s.commentaire ? (
                          <span className="block text-xs text-texte-doux">{s.commentaire}</span>
                        ) : null}
                      </Cellule>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            </div>
          ) : null}
        </Carte>
      ) : null}

      {rapport ? (
        <Carte>
          <TitreCarte>Envoyer le chiffre aux responsables</TitreCarte>
          <DescriptionCarte>
            Par e-mail, l&apos;envoi est automatique. Par WhatsApp, l&apos;application s&apos;ouvre
            avec le message déjà écrit : il reste à appuyer sur Envoyer.
          </DescriptionCarte>
          {destinataires.length === 0 ? (
            <p className="mt-3 text-sm text-texte-doux">
              Aucun responsable pour l&apos;instant.{" "}
              {permissions.includes("parametres.modifier") ? (
                <Link href={`/app/${slug}/responsables`} className="text-marque hover:underline">
                  Ajouter un responsable
                </Link>
              ) : null}
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-bordure" aria-label="Destinataires">
              {destinataires.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <span className="font-medium">
                    {r.prenom} {r.nom}
                  </span>
                  <span className="flex flex-wrap items-start gap-2">
                    {r.email ? (
                      <BoutonAction
                        action={envoyerChiffreEmail.bind(null, restaurant.id, r.id, jour, null)}
                        libelle="Envoyer par e-mail"
                        nom={`Envoyer le chiffre par e-mail à ${r.prenom}`}
                      />
                    ) : null}
                    {r.whatsapp ? (
                      <a
                        href={lienWhatsapp(r.whatsapp, rapport.texte)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center rounded-xl border border-bordure px-4 text-sm font-medium hover:bg-surface-relief"
                        aria-label={`Envoyer le chiffre par WhatsApp à ${r.prenom}`}
                      >
                        Envoyer par WhatsApp
                      </a>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-marque">Voir le message</summary>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-surface-relief p-3 text-sm">
              {rapport.texte}
            </pre>
          </details>
        </Carte>
      ) : null}

      <Carte>
        <TitreCarte>Caisses</TitreCarte>
        <DescriptionCarte>
          Dès qu&apos;une caisse existe, chaque employé ouvre la sienne avec son code avant
          d&apos;encaisser, et la clôture en partant.
        </DescriptionCarte>
        {caisses.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Caisses">
            {caisses.map((caisse) => (
              <li
                key={caisse.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <span className="flex items-center gap-2">
                  <span className="font-medium">{caisse.nom}</span>
                  <span className="text-sm text-texte-doux">
                    fond {montant(caisse.fond_defaut)}
                  </span>
                  {caisse.actif ? null : <Badge>Désactivée</Badge>}
                </span>
                <form action={basculerCaisse.bind(null, restaurant.id, caisse.id, !caisse.actif)}>
                  <Bouton
                    type="submit"
                    variante="secondaire"
                    aria-label={`${caisse.actif ? "Désactiver" : "Activer"} la caisse ${caisse.nom}`}
                  >
                    {caisse.actif ? "Désactiver" : "Activer"}
                  </Bouton>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <FormulaireSimple
            action={ajouterCaisse.bind(null, restaurant.id)}
            nom="Nouvelle caisse"
            libelleBouton="Ajouter la caisse"
            champs={[
              { type: "texte", name: "nom", libelle: "Nom de la caisse", defaut: "Caisse 1" },
              {
                type: "texte",
                name: "fond",
                libelle: "Fond habituel",
                inputMode: "decimal",
                defaut: "0",
              },
            ]}
          />
        </div>
      </Carte>
    </>
  );
}
