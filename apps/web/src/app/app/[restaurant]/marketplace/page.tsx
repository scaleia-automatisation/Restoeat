import type { Metadata } from "next";
import Link from "next/link";
import { Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { urlImage } from "@/modules/catalogue/requetes";
import {
  ajouterPhotoVitrine,
  choisirProduitVedette,
  enregistrerVitrine,
  supprimerPhotoVitrine,
} from "@/modules/marketplace/actions";
import { BanniereProfil } from "@/modules/marketplace/composants/banniere-profil";
import { FormulairePhoto } from "@/modules/marketplace/composants/formulaire-photo";
import { FormulaireProduitVedette } from "@/modules/marketplace/composants/formulaire-produit-vedette";
import { urlImage } from "@/modules/catalogue/requetes";
import { FormulaireVitrine } from "@/modules/marketplace/composants/formulaire-vitrine";
import { ImagePublique } from "@/modules/marketplace/composants/image-publique";
import { reglagesVitrine } from "@/modules/marketplace/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Marketplace" };

export default async function PageMarketplace({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "parametres.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const reglages = await reglagesVitrine(restaurant.id);
  if (!reglages) return null;

  return (
    <>
      <h1 className="text-2xl font-bold">Marketplace</h1>
      <Carte>
        <TitreCarte>Votre vitrine</TitreCarte>
        <DescriptionCarte>
          Les clients trouvent votre restaurant par son nom, sa cuisine ou sa ville, voient votre
          carte et vos horaires. Seuls les produits « visibles sur la marketplace » y figurent.
        </DescriptionCarte>
        {reglages.presence !== "aucune" ? (
          <p className="mt-3 text-sm">
            <Link
              href={`/restaurants/${slug}`}
              target="_blank"
              className="font-medium text-marque hover:underline"
            >
              Voir ma vitrine
            </Link>
          </p>
        ) : null}
        {reglages.presence === "commande" && reglages.modesEnLigne.length === 0 ? (
          <p className="mt-3 text-sm text-alerte">
            Activez « À emporter » ou la livraison dans{" "}
            <Link href={`/app/${slug}/parametres`} className="underline">
              Paramètres
            </Link>{" "}
            pour recevoir des commandes en ligne.
          </p>
        ) : null}
        <div className="mt-4 flex flex-col gap-2">
          <p className="text-sm font-medium text-texte-doux">Aperçu de l&apos;en-tête</p>
          <BanniereProfil
            compacte
            nom={restaurant.nom}
            logo={reglages.logo}
            couverture={reglages.couverture}
            className="max-w-2xl overflow-hidden rounded-2xl border border-bordure bg-surface"
          />
        </div>
        <div className="mt-4">
          <FormulaireVitrine
            action={enregistrerVitrine.bind(
              null,
              restaurant.id,
              reglages.cuisines.map((c) => c.id),
            )}
            presence={reglages.presence}
            description={reglages.description}
            cuisines={reglages.cuisines}
            logo={urlImage(reglages.logo)}
            couverture={urlImage(reglages.couverture)}
          />
        </div>
      </Carte>
      <Carte>
        <TitreCarte>Produit vedette</TitreCarte>
        <DescriptionCarte>
          Quand votre restaurant est à la une, la bannière « Les plats à la une » de la marketplace
          montre ce produit avec sa photo et son prix. Choisissez un plat avec une belle photo.
        </DescriptionCarte>
        <div className="mt-4">
          {reglages.produitsEnLigne.length > 0 ? (
            <FormulaireProduitVedette
              action={choisirProduitVedette.bind(
                null,
                restaurant.id,
                reglages.produitsEnLigne.map((p) => p.id),
              )}
              produits={reglages.produitsEnLigne.map((p) => ({ ...p, image: urlImage(p.image) }))}
              choisi={
                reglages.produitsEnLigne.some((p) => p.id === reglages.produitVedette)
                  ? reglages.produitVedette
                  : null
              }
              devise={reglages.devise}
            />
          ) : (
            <p className="text-sm text-texte-doux">
              Aucun produit visible sur la marketplace pour l&apos;instant : rendez des produits
              visibles dans{" "}
              <Link href={`/app/${slug}/catalogue`} className="underline">
                Catalogue
              </Link>
              .
            </p>
          )}
        </div>
      </Carte>
      <Carte>
        <TitreCarte>Photos</TitreCarte>
        <DescriptionCarte>
          Jusqu&apos;à huit photos de la salle, de l&apos;équipe ou des plats.
        </DescriptionCarte>
        {reglages.photos.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-3" aria-label="Photos de la vitrine">
            {reglages.photos.map((photo) => (
              <li key={photo.id} className="flex flex-col gap-2">
                <ImagePublique
                  chemin={photo.chemin}
                  alt={photo.legende ?? ""}
                  className="h-24 w-36 rounded-xl"
                />
                <form action={supprimerPhotoVitrine.bind(null, restaurant.id, photo.id)}>
                  <Bouton type="submit" variante="secondaire" taille="petite">
                    Retirer
                  </Bouton>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        {reglages.photos.length < 8 ? (
          <div className="mt-4">
            <FormulairePhoto action={ajouterPhotoVitrine.bind(null, restaurant.id)} />
          </div>
        ) : null}
      </Carte>
    </>
  );
}
