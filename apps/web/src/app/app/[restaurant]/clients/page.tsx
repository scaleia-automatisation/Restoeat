import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import {
  Badge,
  Bouton,
  Carte,
  Cellule,
  Champ,
  DescriptionCarte,
  EnTete,
  Tableau,
} from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { fichierClients, nomClient } from "@/modules/clients/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Clients" };

/** Fichier clients (R16) : propre au restaurant, recherche par nom ou téléphone. */
export default async function PageClients({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "clients.gerer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const recherche = ((await searchParams).q ?? "").slice(0, 60);
  const clients = await fichierClients(restaurant.id, recherche);
  const montant = (valeur: number) => formaterMontant(valeur, restaurant.devise);

  return (
    <>
      <h1 className="text-2xl font-bold">Clients</h1>
      <Carte>
        <DescriptionCarte>
          Les clients sont enregistrés à la commande (prénom et téléphone). Ce fichier est propre à
          votre restaurant : aucun autre restaurant n&apos;y a accès.
        </DescriptionCarte>
        <form
          role="search"
          aria-label="Rechercher un client"
          className="mt-4 flex flex-wrap items-end gap-3"
        >
          <div className="min-w-64 flex-1">
            <Champ libelle="Nom ou téléphone" name="q" defaultValue={recherche} />
          </div>
          <Bouton type="submit" variante="secondaire">
            Rechercher
          </Bouton>
        </form>
      </Carte>

      {clients.length === 0 ? (
        <p className="text-texte-doux">
          {recherche ? "Aucun client ne correspond." : "Aucun client pour le moment."}
        </p>
      ) : (
        <Tableau aria-label="Fichier clients">
          <thead>
            <tr>
              <EnTete>Client</EnTete>
              <EnTete>Téléphone</EnTete>
              <EnTete className="text-right">Commandes</EnTete>
              <EnTete className="text-right">Total dépensé</EnTete>
              <EnTete>Dernière commande</EnTete>
            </tr>
          </thead>
          <tbody>
            {clients.map((client) => (
              <tr key={client.id}>
                <Cellule>
                  <Link
                    href={`/app/${slug}/clients/${client.id}`}
                    className="font-medium text-marque hover:underline"
                  >
                    {nomClient(client)}
                  </Link>
                  {client.consentement_marketing ? (
                    <Badge ton="succes" className="ml-2">
                      Accepte les offres
                    </Badge>
                  ) : null}
                </Cellule>
                <Cellule>{client.telephone ?? "—"}</Cellule>
                <Cellule className="text-right">{client.commandes}</Cellule>
                <Cellule className="text-right">{montant(client.total)}</Cellule>
                <Cellule>
                  {client.derniere_commande
                    ? formaterDateHeure(client.derniere_commande, restaurant.fuseauHoraire)
                    : "—"}
                </Cellule>
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}
    </>
  );
}
