import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BoutonRetour } from "@/components/navigation/boutons-navigation";
import { Alerte } from "@/components/ui";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { formaterDateHeure } from "@/lib/dates";
import { passerCommandeEnLigne, passerCommandeParQr } from "@/modules/marketplace/actions";
import { PanierEnLigne } from "@/modules/marketplace/composants/panier-en-ligne";
import { imagesProduits } from "@/modules/marketplace/images-produits";
import { creneauxCommande, emplacementScanne, vitrine } from "@/modules/marketplace/requetes";
import { mesPointsFidelite } from "@/modules/fidelite/requetes";
import { verifierCodePromo } from "@/modules/promos/actions";

export const metadata: Metadata = { title: "Panier" };

export default async function PagePanier({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ borne?: string }>;
}) {
  const [{ slug }, { borne }] = await Promise.all([params, searchParams]);
  // La borne a son propre parcours, du choix du mode au paiement (R17.23).
  if (borne === "1") redirect(`/restaurants/${slug}/commander?borne=1`);
  const [donnees, qr, utilisateur] = await Promise.all([
    vitrine(slug),
    emplacementScanne(slug),
    obtenirUtilisateur(),
  ]);
  const client = utilisateur
    ? {
        prenom: utilisateur.prenom,
        nom: utilisateur.nom,
        telephone: utilisateur.telephone ?? "",
        email: utilisateur.email ?? "",
      }
    : null;
  if (!donnees) notFound();
  const { restaurant } = donnees;
  const ouverteEnLigne =
    restaurant.presence === "commande" && !restaurant.commandes_fermees_jusqu_au;
  const modesEnLigne = ouverteEnLigne
    ? donnees.modes.filter(
        (m): m is typeof m & { mode: "click_collect" | "livraison" } =>
          m.mode === "click_collect" || m.mode === "livraison",
      )
    : [];
  const modes = await Promise.all(
    modesEnLigne.map(async (m) => ({
      mode: m.mode,
      desQuePossible: m.ouvert,
      delaiMinutes: m.delai_minimum,
      creneaux: (await creneauxCommande(slug, m.mode)).map((instant) => ({
        valeur: instant,
        libelle: formaterDateHeure(instant, restaurant.fuseau),
      })),
      frais: m.frais_livraison,
      minimum: m.minimum_commande,
      zone: m.zone_livraison,
      quartiers: m.quartiers ?? [],
      modalites: m.modalites_remise,
    })),
  );
  const possible = modes.length > 0;
  const images = imagesProduits(donnees.produits);
  const fidelite = await mesPointsFidelite(restaurant.id);
  const verifierPromo = verifierCodePromo.bind(null, restaurant.id);

  return (
    <>
      <BoutonRetour repli={`/restaurants/${slug}`} className="self-start" />
      <h1 className="text-2xl font-bold">Ma commande chez {restaurant.nom}</h1>
      {qr?.commande_possible ? (
        <PanierEnLigne
          slug={slug}
          devise={restaurant.devise}
          images={images}
          modes={[
            {
              mode: "sur_place",
              desQuePossible: true,
              delaiMinutes: 0,
              creneaux: [],
              frais: 0,
              minimum: 0,
              zone: null,
              quartiers: [],
              modalites: null,
            },
          ]}
          emplacement={qr.emplacement}
          passer={passerCommandeParQr.bind(null, qr.jeton)}
          client={client}
          verifierPromo={verifierPromo}
          fidelite={fidelite}
        />
      ) : possible ? (
        <PanierEnLigne
          slug={slug}
          devise={restaurant.devise}
          images={images}
          modes={modes}
          passer={passerCommandeEnLigne.bind(null, slug)}
          client={client}
          verifierPromo={verifierPromo}
          fidelite={fidelite}
        />
      ) : (
        <Alerte ton="alerte">
          {restaurant.commandes_fermees_jusqu_au
            ? "Les commandes en ligne sont momentanément fermées."
            : "Ce restaurant ne prend pas de commande en ligne."}
        </Alerte>
      )}
    </>
  );
}
