import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formaterMontant } from "@restoeat/shared";
import { RafraichirDans } from "@/components/rafraichir-dans";
import { Carte, DescriptionCarte, TitreCarte, VoileBientot } from "@/components/ui";
import { AjoutProduit } from "@/modules/marketplace/composants/ajout-produit";
import { ImagePublique } from "@/modules/marketplace/composants/image-publique";
import { ResumePanier } from "@/modules/marketplace/composants/resume-panier";
import {
  commandePossible,
  detailProduit,
  emplacementScanne,
  produitPourComposition,
  vitrine,
} from "@/modules/marketplace/requetes";

type Parametres = Promise<{ slug: string; produit: string }>;

export async function generateMetadata({ params }: { params: Parametres }): Promise<Metadata> {
  const { slug, produit } = await params;
  const detail = await detailProduit(slug, produit);
  return { title: detail?.nom ?? "Produit introuvable" };
}

export default async function PageProduit({ params }: { params: Parametres }) {
  const { slug, produit: produitId } = await params;
  const [donnees, produit, qr] = await Promise.all([
    vitrine(slug),
    detailProduit(slug, produitId),
    emplacementScanne(slug),
  ]);
  if (!donnees || !produit) notFound();
  const montant = (valeur: number) => formaterMontant(valeur, donnees.restaurant.devise);
  const commandeEnLigne = commandePossible(donnees, qr);

  return (
    <>
      <RafraichirDans secondes={donnees.restaurant.changement_dans} />
      <Link
        href={`/restaurants/${slug}`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← {donnees.restaurant.nom}
      </Link>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="relative overflow-hidden rounded-2xl bg-surface-relief">
          <ImagePublique
            chemin={produit.image}
            alt={produit.nom}
            className="aspect-square w-full"
          />
          {produit.disponible ? null : <VoileBientot taille="grande" />}
        </div>
        <div className="flex flex-col gap-3">
          {produit.categorie ? (
            <p className="text-sm text-texte-doux">{produit.categorie}</p>
          ) : null}
          <h1 className="text-2xl font-bold">{produit.nom}</h1>
          <p className="flex items-center gap-2 text-xl font-semibold">{montant(produit.prix)}</p>
          {produit.description ? (
            <p className="whitespace-pre-line text-texte-doux">{produit.description}</p>
          ) : null}
          {produit.composition ? (
            <p className="whitespace-pre-line text-sm">
              <span className="font-medium">Composition :</span> {produit.composition}
            </p>
          ) : null}
          {produit.allergenes.length > 0 ? (
            <p className="text-sm">
              <span className="font-medium">Allergènes :</span> {produit.allergenes.join(", ")}
            </p>
          ) : null}
          <AjoutProduit
            slug={slug}
            devise={donnees.restaurant.devise}
            produit={produitPourComposition(produit)}
            commandeOuverte={commandeEnLigne}
          />
          {produit.variantes.length > 0 ? (
            <Carte>
              <TitreCarte>Tailles et variantes</TitreCarte>
              <ul className="mt-2 flex flex-col gap-1 text-sm" aria-label="Variantes">
                {produit.variantes.map((variante) => (
                  <li key={variante.id} className="flex justify-between gap-3">
                    <span>
                      {variante.nom}
                      {variante.disponible ? "" : " (bientôt de retour)"}
                    </span>
                    <span className="font-medium">{montant(variante.prix)}</span>
                  </li>
                ))}
              </ul>
            </Carte>
          ) : null}
          {produit.etapes.map((etape) => (
            <Carte key={etape.id}>
              <TitreCarte>
                {etape.titre}
                {etape.obligatoire ? " (obligatoire)" : ""}
              </TitreCarte>
              {etape.description ? <DescriptionCarte>{etape.description}</DescriptionCarte> : null}
              <ul
                className="mt-2 flex flex-col gap-1 text-sm"
                aria-label={`Choix : ${etape.titre}`}
              >
                {etape.choix.map((choix) => (
                  <li key={choix.id} className="flex justify-between gap-3">
                    <span>
                      {choix.nom}
                      {choix.disponible ? "" : " (bientôt de retour)"}
                    </span>
                    {choix.prix_supplement > 0 ? (
                      <span className="text-texte-doux">+ {montant(choix.prix_supplement)}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Carte>
          ))}
        </div>
      </div>
      {commandeEnLigne ? <ResumePanier slug={slug} devise={donnees.restaurant.devise} /> : null}
    </>
  );
}
