import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle, SkipForward } from "lucide-react";
import { Alerte, Badge, Carte, DescriptionCarte } from "@/components/ui";
import {
  lancerCommandeTest,
  mettreEnService,
  passerEtape,
} from "@/modules/mise-en-service/actions";
import { BoutonAction } from "@/modules/mise-en-service/composants/bouton-action";
import { avancement, ETAPES_MISE_EN_SERVICE } from "@/modules/mise-en-service/etapes";
import { etatMiseEnService } from "@/modules/mise-en-service/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Mise en service" };

/** Assistant de mise en service en 10 étapes (R21), à passer et reprendre à volonté. */
export default async function PageMiseEnService({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "parametres.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const etat = await etatMiseEnService(restaurant.id);
  if (!etat) return <Alerte ton="danger">Assistant indisponible. Réessayez.</Alerte>;
  const fait = avancement(etat);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">Mise en service</h1>
        <p className="mt-1 text-texte-doux">
          {fait} étape{fait > 1 ? "s" : ""} sur 10. Vous pouvez passer une étape et y revenir plus
          tard.
        </p>
      </div>
      {etat.terminee_le ? <Alerte ton="succes">Votre restaurant est en service.</Alerte> : null}
      <ol className="flex flex-col gap-3" aria-label="Étapes de la mise en service">
        {ETAPES_MISE_EN_SERVICE.map((etape, index) => {
          const faite = etat.faites[etape.code];
          const passee = !faite && etat.passees.includes(etape.code);
          return (
            <li key={etape.code}>
              <Carte className="flex flex-wrap items-start gap-4">
                <span className="mt-0.5" aria-hidden>
                  {faite ? (
                    <CheckCircle2 className="size-6 text-succes" />
                  ) : passee ? (
                    <SkipForward className="size-6 text-texte-doux" />
                  ) : (
                    <Circle className="size-6 text-texte-doux" />
                  )}
                </span>
                <div className="flex min-w-60 flex-1 flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {index + 1}. {etape.titre}
                    {faite ? (
                      <Badge ton="succes">Fait</Badge>
                    ) : passee ? (
                      <Badge>Passée</Badge>
                    ) : (
                      <Badge ton="alerte">À faire</Badge>
                    )}
                  </p>
                  <DescriptionCarte>{etape.texte}</DescriptionCarte>
                  {etape.lien && !faite ? (
                    <Link
                      href={`/app/${slug}/${etape.lien}`}
                      className="text-sm font-medium text-marque hover:underline"
                    >
                      Ouvrir {etape.titre.toLowerCase()} →
                    </Link>
                  ) : null}
                </div>
                <div className="flex flex-col items-end gap-2">
                  {etape.code === "commande_test" ? (
                    <BoutonAction
                      libelle="Lancer une commande de test"
                      action={lancerCommandeTest.bind(null, slug, restaurant.id)}
                    />
                  ) : null}
                  {etape.code === "mise_en_service" && !faite ? (
                    <BoutonAction
                      libelle="Mettre en service"
                      variante="principal"
                      action={mettreEnService.bind(null, slug, restaurant.id)}
                    />
                  ) : null}
                  {etape.passable && !faite ? (
                    <BoutonAction
                      libelle={passee ? `Reprendre : ${etape.titre}` : `Passer : ${etape.titre}`}
                      action={passerEtape.bind(null, slug, restaurant.id, etape.code, !passee)}
                    />
                  ) : null}
                </div>
              </Carte>
            </li>
          );
        })}
      </ol>
    </>
  );
}
