import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RafraichirDans } from "@/components/rafraichir-dans";
import { urlImage } from "@/modules/catalogue/requetes";
import { BorneCommande } from "@/modules/marketplace/composants/borne-commande";
import {
  commandePossible,
  emplacementScanne,
  sansLivraison,
  sectionsCarte,
  vitrine,
} from "@/modules/marketplace/requetes";

type Parametres = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Parametres }): Promise<Metadata> {
  const donnees = await vitrine((await params).slug);
  return {
    title: donnees ? `Commander · ${donnees.restaurant.nom}` : "Restaurant introuvable",
    robots: { index: false },
  };
}

/** Commande en plein écran, comme sur une borne en restaurant (R17.19). */
export default async function PageBorne({
  params,
  searchParams,
}: {
  params: Parametres;
  searchParams: Promise<{ apercu?: string; essai?: string; borne?: string }>;
}) {
  const [{ slug }, { apercu, essai, borne }] = await Promise.all([params, searchParams]);
  const [donnees, qr] = await Promise.all([vitrine(slug), emplacementScanne(slug)]);
  if (!donnees) notFound();
  const sections = sectionsCarte(donnees);
  // Onglet « Borne » du restaurant : la borne se regarde avant même d'ouvrir les commandes.
  const enEssai = essai === "1";
  const surBorne = borne === "1";
  const possible = commandePossible(surBorne ? sansLivraison(donnees) : donnees, qr);
  if ((!enEssai && !possible) || sections.length === 0) {
    // La borne ne renvoie pas vers la vitrine : la livraison y est proposée.
    redirect(surBorne ? `/restaurants/${slug}/panier?borne=1` : `/restaurants/${slug}`);
  }
  const { restaurant } = donnees;
  // Aperçu depuis « Réglages des écrans » : on regarde, on ne commande pas.
  return (
    <div inert={apercu === "1"}>
      <RafraichirDans secondes={restaurant.changement_dans} />
      <BorneCommande
        slug={restaurant.slug}
        surBorne={surBorne}
        nom={restaurant.nom}
        essai={enEssai}
        logo={urlImage(restaurant.logo)}
        devise={restaurant.devise}
        emplacement={qr?.commande_possible ? qr.emplacement : null}
        sections={sections.map((section) => {
          const produits = section.produits.map((produit) => ({
            id: produit.id,
            nom: produit.nom,
            description: produit.description,
            prix: produit.prix,
            image: urlImage(produit.image),
            disponible: produit.disponible,
            personnalisable: produit.personnalisable,
          }));
          return {
            id: section.id,
            nom: section.nom,
            fermee: section.fermee,
            // Sans image de catégorie, la photo du premier plat illustre la rubrique.
            image:
              urlImage(section.image) ?? produits.find((produit) => produit.image)?.image ?? null,
            produits,
          };
        })}
      />
    </div>
  );
}
