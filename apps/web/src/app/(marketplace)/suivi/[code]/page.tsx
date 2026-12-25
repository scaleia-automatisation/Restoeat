import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Phone } from "lucide-react";
import { detailRemise, formaterMontant } from "@restoeat/shared";
import { Alerte, Badge, Carte, TitreCarte } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formaterDateHeure, formaterHeure } from "@/lib/dates";
import { ListeChoix } from "@/modules/commandes/composants/liste-choix";
import { adresseEatresto } from "@/lib/email";
import {
  LIBELLES_MODES,
  LIBELLES_PAIEMENTS,
  LIBELLES_STATUTS,
  type StatutCommande,
  type StatutPaiement,
} from "@/modules/commandes/requetes";
import { Actualisation } from "@/modules/marketplace/composants/actualisation";
import { suiviCommande } from "@/modules/marketplace/requetes";

export const metadata: Metadata = { title: "Suivi de commande", robots: { index: false } };

const ETAPES: { statuts: StatutCommande[]; libelle: string }[] = [
  { statuts: ["en_attente", "nouvelle"], libelle: "Reçue" },
  { statuts: ["en_preparation"], libelle: "En préparation" },
  { statuts: ["prete"], libelle: "Prête" },
  { statuts: ["servie", "recuperee"], libelle: "Remise" },
];

export default async function PageSuivi({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const suivi = await suiviCommande(code);
  if (!suivi) notFound();
  const statut = suivi.statut as StatutCommande;
  const { devise, fuseau } = suivi.restaurant;
  const montant = (valeur: number) => formaterMontant(valeur, devise);
  const rang = ETAPES.findIndex((etape) => etape.statuts.includes(statut));
  const terminee = ["servie", "recuperee", "annulee"].includes(statut);
  const reste = suivi.total - suivi.remise - suivi.montant_paye;

  return (
    <>
      <Actualisation secondes={10} active={!terminee} />
      <section className="flex flex-col items-center gap-2 text-center">
        <CheckCircle2 className="size-12 text-succes" aria-hidden />
        <h1 className="text-2xl font-bold">Commande n° {suivi.numero}</h1>
        <p className="text-texte-doux">
          {suivi.restaurant.nom} · {LIBELLES_MODES[suivi.mode]}
          {suivi.emplacement ? ` · ${suivi.emplacement}` : ""}
          {suivi.programmee_pour
            ? ` · ${suivi.mode === "livraison" ? "livraison" : "retrait"} prévu le ${formaterDateHeure(suivi.programmee_pour, fuseau)}`
            : ""}
        </p>
        <p>
          <Badge ton={statut === "annulee" ? "danger" : statut === "prete" ? "succes" : "info"}>
            {LIBELLES_STATUTS[statut]}
          </Badge>
        </p>
      </section>

      {statut === "annulee" ? (
        <Alerte ton="danger">
          Cette commande a été annulée
          {suivi.motif_annulation ? ` : ${suivi.motif_annulation}` : "."}
        </Alerte>
      ) : (
        <ol className="grid grid-cols-4 gap-2 text-center text-sm" aria-label="Avancement">
          {ETAPES.map((etape, index) => (
            <li
              key={etape.libelle}
              aria-current={index === rang ? "step" : undefined}
              className={
                index <= rang
                  ? "rounded-xl bg-marque px-2 py-3 font-semibold text-sur-marque"
                  : "rounded-xl bg-surface-relief px-2 py-3 text-texte-doux"
              }
            >
              {etape.libelle}
            </li>
          ))}
        </ol>
      )}
      {statut === "en_attente" && !suivi.programmee_pour ? (
        <Alerte ton="info">
          Commande reçue : le restaurant doit l&apos;accepter. Cette page se met à jour toute seule.
        </Alerte>
      ) : null}
      {statut === "prete" ? (
        <Alerte ton="succes">
          {suivi.mode === "livraison"
            ? "Votre commande est prête : elle part en livraison."
            : "Votre commande est prête : vous pouvez venir la chercher."}
        </Alerte>
      ) : null}

      {suivi.adresse_livraison ? (
        <Carte>
          <TitreCarte>Livraison</TitreCarte>
          <p className="mt-2">{suivi.adresse_livraison}</p>
        </Carte>
      ) : null}

      <Carte>
        <TitreCarte>Détail</TitreCarte>
        <ul className="mt-3 divide-y divide-bordure" aria-label="Produits commandés">
          {suivi.lignes.map((ligne, index) => (
            <li key={index} className="py-2">
              <span className="flex items-baseline justify-between gap-3">
                <span
                  className={cn(
                    "min-w-0 break-words text-lg font-bold",
                    ligne.annulee && "text-texte-doux line-through",
                  )}
                >
                  {ligne.quantite} × {ligne.nom}
                  {ligne.variante ? ` · ${ligne.variante}` : ""}
                </span>
                <span className="shrink-0">{montant(ligne.prix)}</span>
              </span>
              <ListeChoix
                lignes={ligne.options.length > 0 ? [ligne.options.join(", ")] : []}
                className={ligne.annulee ? "text-texte-doux [&_span]:line-through" : undefined}
              />
            </li>
          ))}
        </ul>
        {suivi.frais_livraison > 0 ? (
          <p className="mt-2 flex justify-between text-sm">
            <span>Frais de livraison</span>
            <span>{montant(suivi.frais_livraison)}</span>
          </p>
        ) : null}
        {detailRemise({
          remise: suivi.remise,
          remiseLibelle: suivi.remise_libelle,
          codePromo: suivi.code_promo,
          pourcentage: suivi.code_promo_pourcentage,
          remisePoints: suivi.remise_points,
          pointsUtilises: suivi.points_utilises,
        }).map((ligne) => (
          <p key={ligne.libelle} className="mt-2 flex justify-between text-sm">
            <span>{ligne.libelle}</span>
            <span>− {montant(ligne.montant)}</span>
          </p>
        ))}
        <p className="mt-2 flex justify-between text-lg font-bold">
          <span>Total</span>
          <span>{montant(suivi.total - suivi.remise)}</span>
        </p>
        {suivi.carte_fidelite ? (
          <p className="mt-1 text-sm">Carte de fidélité : {suivi.carte_fidelite}</p>
        ) : null}
        {suivi.points_gagnes > 0 ? (
          <p className="mt-1 text-sm font-semibold text-succes">
            + {suivi.points_gagnes} points de fidélité gagnés
          </p>
        ) : null}
        <p className="mt-1 text-sm text-texte-doux">
          {LIBELLES_PAIEMENTS[suivi.statut_paiement as StatutPaiement]}
          {reste > 0 && statut !== "annulee"
            ? ` · ${montant(reste)} à régler ${suivi.mode === "livraison" ? "à la livraison" : "au restaurant"}.`
            : "."}
        </p>
      </Carte>

      <Carte>
        <TitreCarte>Le restaurant</TitreCarte>
        <p className="mt-2 text-sm">
          {suivi.restaurant.adresse || suivi.restaurant.nom}
          {suivi.restaurant.telephone ? (
            <>
              {" · "}
              <a
                href={`tel:${suivi.restaurant.telephone.replace(/\s/g, "")}`}
                className="inline-flex items-center gap-1 text-marque hover:underline"
              >
                <Phone className="size-3.5" aria-hidden />
                {suivi.restaurant.telephone}
              </a>
            </>
          ) : null}
        </p>
        <p className="mt-2 text-sm text-texte-doux">
          Commande passée à {formaterHeure(suivi.cree_le, fuseau)}. Gardez ce lien pour suivre votre
          commande.
        </p>
        <p className="mt-2 text-sm text-texte-doux">
          Un problème avec cette commande ? Écrivez-nous à{" "}
          <a
            href={`mailto:${adresseEatresto("commande")}?subject=${encodeURIComponent(`Commande n° ${suivi.numero} chez ${suivi.restaurant.nom}`)}`}
            className="text-marque hover:underline"
          >
            {adresseEatresto("commande")}
          </a>
          .
        </p>
        <Link
          href={`/restaurants/${suivi.restaurant.slug}`}
          className="mt-3 inline-block text-sm font-medium text-marque hover:underline"
        >
          Revenir à la carte
        </Link>
      </Carte>
    </>
  );
}
