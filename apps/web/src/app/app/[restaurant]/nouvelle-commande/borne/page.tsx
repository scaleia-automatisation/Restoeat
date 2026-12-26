import type { Metadata } from "next";
import { Maximize } from "lucide-react";
import { Alerte } from "@/components/ui";
import { EnTeteNouvelleCommande } from "@/modules/commandes/composants/en-tete-nouvelle-commande";
import {
  commandePossible,
  emplacementScanne,
  sectionsCarte,
  vitrine,
} from "@/modules/marketplace/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Borne" };

/** La borne telle que le client la voit : on peut tout toucher, rien n'est commandé (R17.19). */
export default async function PageBorneRestaurant({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "commandes.creer");
  if (!contexte) return null;
  const [donnees, qr] = await Promise.all([vitrine(slug), emplacementScanne(slug)]);
  const adresse = `/restaurants/${slug}/commander?borne=1&essai=1`;

  return (
    <>
      <EnTeteNouvelleCommande slug={slug} actif="borne" />
      {donnees && sectionsCarte(donnees).length > 0 ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-texte-doux">
              Ce que le client voit quand il commande seul. Essayez : rien n&apos;est envoyé.
            </p>
            <a
              href={adresse}
              target="_blank"
              rel="noopener"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-bordure bg-surface px-4 text-sm font-semibold hover:bg-surface-relief"
            >
              <Maximize className="size-4" aria-hidden />
              Voir en grand
            </a>
          </div>
          {commandePossible(donnees, qr) ? null : (
            <Alerte ton="alerte">
              Les clients ne peuvent pas encore commander seuls : ouvrez les commandes en ligne dans
              « Marketplace ».
            </Alerte>
          )}
          <iframe
            src={adresse}
            title="Borne de commande"
            className="h-[calc(100dvh-9rem)] min-h-[36rem] w-full rounded-2xl border border-bordure bg-fond shadow-sm"
          />
        </>
      ) : (
        <Alerte ton="alerte">
          La borne n&apos;a encore rien à montrer : mettez le restaurant et au moins un produit en
          ligne.
        </Alerte>
      )}
    </>
  );
}
