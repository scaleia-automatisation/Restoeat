import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formaterMontant, valeurRemise } from "@restoeat/shared";
import {
  Alerte,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { anonymiserClient, modifierClient } from "@/modules/clients/actions";
import { ficheClient, nomClient } from "@/modules/clients/requetes";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import {
  LIBELLES_MODES,
  LIBELLES_STATUTS,
  type ModeCommande,
  type StatutCommande,
} from "@/modules/commandes/requetes";
import { profilsRemise } from "@/modules/remises/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Fiche client" };

export default async function PageFicheClient({
  params,
}: {
  params: Promise<{ restaurant: string; client: string }>;
}) {
  const { restaurant: slug, client: clientId } = await params;
  const contexte = await exigerContexte(slug, "clients.gerer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [client, profils] = await Promise.all([
    ficheClient(clientId),
    profilsRemise(restaurant.id),
  ]);
  if (!client || client.restaurant_id !== restaurant.id) notFound();
  const montant = (valeur: number) => formaterMontant(valeur, restaurant.devise);
  const date = (iso: string) => formaterDateHeure(iso, restaurant.fuseauHoraire);
  const anonymise = Boolean(client.anonymise_le);

  return (
    <>
      <h1 className="text-2xl font-bold">{nomClient(client)}</h1>
      {anonymise ? (
        <Alerte ton="info">
          Coordonnées effacées le {date(client.anonymise_le!)}. Les montants des commandes restent
          dans la comptabilité.
        </Alerte>
      ) : null}

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Totaux du client">
        <Carte>
          <dt className="text-sm text-texte-doux">Commandes</dt>
          <dd className="text-2xl font-bold">{client.totaux.commandes}</dd>
        </Carte>
        <Carte>
          <dt className="text-sm text-texte-doux">Total dépensé</dt>
          <dd className="text-2xl font-bold">{montant(client.totaux.total)}</dd>
        </Carte>
        <Carte>
          <dt className="text-sm text-texte-doux">Points de fidélité</dt>
          <dd className="text-2xl font-bold">{client.points}</dd>
        </Carte>
        <Carte>
          <dt className="text-sm text-texte-doux">Dernière commande</dt>
          <dd className="text-lg font-semibold">
            {client.totaux.derniere ? date(client.totaux.derniere) : "—"}
          </dd>
        </Carte>
      </dl>

      {anonymise ? null : (
        <Carte>
          <TitreCarte>Coordonnées et préférences</TitreCarte>
          <DescriptionCarte>
            Téléphone : {client.telephone ?? "—"}
            {client.carte_fidelite ? ` · Carte de fidélité : ${client.carte_fidelite}` : ""}
            {client.compte_connecte ? " · compte Eatresto" : ""}
          </DescriptionCarte>
          <div className="mt-4">
            <FormulaireSimple
              action={modifierClient.bind(null, slug, client.id)}
              nom="Fiche client"
              libelleBouton="Enregistrer"
              champs={[
                { type: "texte", name: "prenom", libelle: "Prénom", defaut: client.prenom ?? "" },
                { type: "texte", name: "nom", libelle: "Nom", defaut: client.nom ?? "" },
                {
                  type: "texte",
                  name: "email",
                  libelle: "E-mail",
                  aide: "Avec l'e-mail de son compte, le client utilise aussi ses points en ligne.",
                  defaut: client.email ?? "",
                },
                {
                  type: "texte",
                  name: "preferences",
                  libelle: "Préférences",
                  aide: "Allergies, habitudes… 500 caractères au maximum.",
                  defaut: client.preferences ?? "",
                },
                {
                  type: "liste",
                  name: "profilRemise",
                  libelle: "Profil de remise",
                  options: [
                    { valeur: "", libelle: "Aucun" },
                    ...profils
                      .filter((profil) => !profil.employe)
                      .map((profil) => ({
                        valeur: profil.id,
                        libelle:
                          profil.actif && profil.valeur > 0
                            ? `${profil.nom} (-${valeurRemise(profil.type, profil.valeur, restaurant.devise)})`
                            : profil.nom,
                      })),
                  ],
                  defaut: client.profil_remise_id ?? "",
                },
                {
                  type: "case",
                  name: "consentement",
                  libelle: "Accepte de recevoir des offres (consentement donné par le client)",
                  defaut: client.consentement_marketing,
                },
              ]}
            />
          </div>
          {client.consentement_le ? (
            <p className="mt-2 text-sm text-texte-doux">
              Consentement enregistré le {date(client.consentement_le)}.
            </p>
          ) : null}
        </Carte>
      )}

      <Carte>
        <TitreCarte>Historique</TitreCarte>
        {client.commandes.length === 0 ? (
          <p className="mt-2 text-sm text-texte-doux">Aucune commande.</p>
        ) : (
          <div className="mt-3">
            <Tableau aria-label="Historique des commandes">
              <thead>
                <tr>
                  <EnTete>Date</EnTete>
                  <EnTete>N°</EnTete>
                  <EnTete>Mode</EnTete>
                  <EnTete>Statut</EnTete>
                  <EnTete className="text-right">Total</EnTete>
                </tr>
              </thead>
              <tbody>
                {client.commandes.map((commande) => (
                  <tr key={commande.id}>
                    <Cellule>{date(commande.cree_le)}</Cellule>
                    <Cellule>
                      <Link
                        href={`/app/${slug}/commandes/${commande.id}`}
                        className="text-marque hover:underline"
                      >
                        {commande.numero}
                      </Link>
                    </Cellule>
                    <Cellule>{LIBELLES_MODES[commande.mode as ModeCommande]}</Cellule>
                    <Cellule>{LIBELLES_STATUTS[commande.statut as StatutCommande]}</Cellule>
                    <Cellule className="text-right">{montant(commande.total)}</Cellule>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          </div>
        )}
      </Carte>

      {anonymise ? null : (
        <Carte>
          <TitreCarte>Données personnelles</TitreCarte>
          <DescriptionCarte>
            À la demande du client : téléchargez ses données, ou effacez ses coordonnées. Les
            montants restent pour la comptabilité. L&apos;effacement est définitif.
          </DescriptionCarte>
          <a
            href={`/app/${slug}/clients/${client.id}/export`}
            className="mt-3 inline-block text-sm font-medium text-marque hover:underline"
          >
            Télécharger ses données
          </a>
          <div className="mt-4">
            <FormulaireSimple
              action={anonymiserClient.bind(null, slug, restaurant.id, client.id)}
              nom="Anonymiser le client"
              libelleBouton="Anonymiser ce client"
              champs={[
                {
                  type: "case",
                  name: "confirmation",
                  libelle: "Je confirme l'effacement définitif des coordonnées",
                },
              ]}
            />
          </div>
        </Carte>
      )}
    </>
  );
}
