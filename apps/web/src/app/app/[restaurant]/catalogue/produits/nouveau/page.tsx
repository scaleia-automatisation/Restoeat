import type { Metadata } from "next";
import Link from "next/link";
import { DEVISES, formaterTaux, tvaProposee } from "@restoeat/shared";
import { Carte } from "@/components/ui";
import { enregistrerProduit } from "@/modules/catalogue/actions";
import { FormulaireProduit } from "@/modules/catalogue/composants/formulaire-produit";
import { categoriesRestaurant } from "@/modules/catalogue/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Nouveau produit" };

export default async function PageNouveauProduit({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "catalogue.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const categories = await categoriesRestaurant(restaurant.id);
  const taux = formaterTaux(tvaProposee(restaurant.pays));

  return (
    <>
      <Link
        href={`/app/${slug}/catalogue`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Catalogue
      </Link>
      <h1 className="text-2xl font-bold">Nouveau produit</h1>
      <Carte>
        <FormulaireProduit
          action={enregistrerProduit.bind(null, restaurant.id, null)}
          nouveau
          imageActuelle={null}
          symboleDevise={DEVISES[restaurant.devise].symbole}
          categories={categories.map((categorie) => ({
            valeur: categorie.id,
            libelle: categorie.nom,
          }))}
          initial={{
            nom: "",
            description: "",
            categorieId: "",
            prix: "",
            tvaSurPlace: taux,
            tvaEmporter: taux,
            tempsPreparation: "",
            allergenes: "",
            visibleMarketplace: true,
            actif: true,
            imprimeEtiquette: false,
          }}
        />
      </Carte>
    </>
  );
}
