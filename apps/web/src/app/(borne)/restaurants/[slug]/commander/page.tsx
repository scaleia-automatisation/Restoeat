import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { languesProposees } from "@/lib/langues/langues";
import { TEXTES } from "@/lib/langues/textes";
import { RafraichirDans } from "@/components/rafraichir-dans";
import { MessageBorne, ParcoursBorne } from "@/modules/borne/composants/parcours-borne";
import { modesBorne, reglagesBorne } from "@/modules/borne/requetes";
import { urlImage } from "@/modules/catalogue/requetes";
import { passerCommandeALaBorne } from "@/modules/marketplace/actions";
import { BorneCommande } from "@/modules/marketplace/composants/borne-commande";
import {
  commandePossible,
  emplacementScanne,
  sectionsCarte,
  vitrine,
} from "@/modules/marketplace/requetes";
import { verifierCodePromo } from "@/modules/promos/actions";

type Parametres = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Parametres }): Promise<Metadata> {
  const donnees = await vitrine((await params).slug);
  return {
    title: donnees ? `Commander · ${donnees.restaurant.nom}` : "Restaurant introuvable",
    robots: { index: false },
  };
}

/**
 * Commande en plein écran : le menu du client en ligne (R17.19), ou le parcours complet de la borne
 * du restaurant avec `?borne=1` (R17.23).
 */
export default async function PageBorne({
  params,
  searchParams,
}: {
  params: Parametres;
  searchParams: Promise<{ apercu?: string; essai?: string; borne?: string }>;
}) {
  const [{ slug }, { apercu, essai, borne }] = await Promise.all([params, searchParams]);
  const donnees = await vitrine(slug);
  if (!donnees) notFound();
  const { restaurant } = donnees;
  const sections = sectionsCarte(donnees).map((section) => {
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
      image: urlImage(section.image) ?? produits.find((produit) => produit.image)?.image ?? null,
      produits,
    };
  });

  if (borne === "1") {
    // Aperçu : on regarde seulement. Essai : on touche tout, mais rien n'est commandé.
    const enApercu = apercu === "1";
    const enEssai = essai === "1";
    const reglages = await reglagesBorne(slug);
    const langues = languesProposees(reglages?.langues ?? null, restaurant.pays);
    const modes = modesBorne(donnees);
    const proposes = enEssai && modes.length === 0 ? MODES_ESSAI : modes;
    return (
      <div inert={enApercu}>
        <RafraichirDans secondes={restaurant.changement_dans} />
        {!enEssai && !enApercu && !reglages?.autorisee ? (
          <MessageBorne
            titre="Borne non activée"
            texte="Dans l'espace du restaurant, ouvrez « Réglages des écrans » puis « Ouvrir la borne » sur cet appareil."
          />
        ) : sections.length === 0 ||
          proposes.length === 0 ||
          (!enEssai && restaurant.commandes_fermees_jusqu_au) ? (
          <MessageBorne
            langue={langues[0]!}
            titre={TEXTES[langues[0]!].borneFermee}
            texte={TEXTES[langues[0]!].allezAuComptoir}
          />
        ) : (
          <ParcoursBorne
            slug={restaurant.slug}
            nom={restaurant.nom}
            logo={urlImage(restaurant.logo)}
            devise={restaurant.devise}
            pays={restaurant.pays}
            modes={enEssai ? proposes.map((mode) => ({ ...mode, ouvert: true })) : proposes}
            moyens={reglages?.moyens ?? []}
            fidelite={reglages?.fidelite ?? false}
            sections={sections}
            langues={langues}
            essai={enEssai}
            passer={passerCommandeALaBorne.bind(null, slug)}
            verifierPromo={verifierCodePromo.bind(null, restaurant.id)}
          />
        )}
      </div>
    );
  }

  const qr = await emplacementScanne(slug);
  if (!commandePossible(donnees, qr) || sections.length === 0) redirect(`/restaurants/${slug}`);
  return (
    <>
      <RafraichirDans secondes={restaurant.changement_dans} />
      <BorneCommande
        slug={restaurant.slug}
        nom={restaurant.nom}
        logo={urlImage(restaurant.logo)}
        devise={restaurant.devise}
        emplacement={qr?.commande_possible ? qr.emplacement : null}
        sections={sections}
      />
    </>
  );
}

const MODES_ESSAI = [
  { mode: "sur_place", ouvert: true },
  { mode: "emporter", ouvert: true },
] as const;
