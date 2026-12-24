import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, MapPin, Phone, ShoppingBag } from "lucide-react";
import { formaterMontant, JOURS_SEMAINE } from "@restoeat/shared";
import { BoutonRetour } from "@/components/navigation/boutons-navigation";
import { RafraichirDans } from "@/components/rafraichir-dans";
import { Alerte, Badge, Carte, DescriptionCarte, TitreCarte, VoileBientot } from "@/components/ui";
import { AjoutRapide } from "@/modules/marketplace/composants/ajout-rapide";
import { BanniereProfil } from "@/modules/marketplace/composants/banniere-profil";
import { ImagePublique } from "@/modules/marketplace/composants/image-publique";
import { RecapCommande } from "@/modules/marketplace/composants/recap-commande";
import { ResumePanier } from "@/modules/marketplace/composants/resume-panier";
import { imagesProduits } from "@/modules/marketplace/images-produits";
import {
  commandePossible,
  emplacementScanne,
  sectionsCarte,
  vitrine,
  type ModeEnLigne,
  type Vitrine,
} from "@/modules/marketplace/requetes";

const LIBELLES_MODES: Record<ModeEnLigne, string> = {
  sur_place: "Sur place",
  emporter: "À emporter",
  click_collect: "À emporter",
  livraison: "Livraison",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const donnees = await vitrine((await params).slug);
  return { title: donnees?.restaurant.nom ?? "Restaurant introuvable" };
}

function horairesParJour(horaires: Vitrine["horaires"], mode: ModeEnLigne) {
  return JOURS_SEMAINE.map((jour) => ({
    jour: jour.libelle,
    plages: horaires
      .filter((h) => h.mode === mode && h.jour === jour.valeur)
      .map((h) => `${h.ouverture} – ${h.fermeture}`),
  }));
}

export default async function PageVitrine({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [donnees, qr] = await Promise.all([vitrine(slug), emplacementScanne(slug)]);
  if (!donnees) notFound();
  const { restaurant } = donnees;
  const montant = (valeur: number) => formaterMontant(valeur, restaurant.devise);
  const modeHoraires = (["sur_place", "click_collect", "emporter", "livraison"] as const).find(
    (mode) => donnees.horaires.some((h) => h.mode === mode),
  );
  const adresse = [restaurant.adresse, restaurant.code_postal, restaurant.ville]
    .filter(Boolean)
    .join(", ");
  const lienCarte =
    restaurant.latitude !== null && restaurant.longitude !== null
      ? `https://www.openstreetmap.org/?mlat=${restaurant.latitude}&mlon=${restaurant.longitude}#map=17/${restaurant.latitude}/${restaurant.longitude}`
      : adresse
        ? `https://www.openstreetmap.org/search?query=${encodeURIComponent(adresse)}`
        : null;
  const enLigne = donnees.modes.filter((m) => m.mode === "click_collect" || m.mode === "livraison");
  const commandeEnLigne = commandePossible(donnees, qr);
  const sections = sectionsCarte(donnees);

  return (
    <>
      <BoutonRetour repli="/restaurants" className="self-start" />
      <RafraichirDans secondes={restaurant.changement_dans} />
      <section className="overflow-hidden rounded-2xl border border-bordure bg-surface">
        <BanniereProfil
          nom={restaurant.nom}
          logo={restaurant.logo}
          couverture={restaurant.couverture}
        >
          {donnees.cuisines.length > 0 ? (
            <p className="text-sm text-texte-doux">
              {donnees.cuisines.map((c) => c.nom).join(" · ")}
            </p>
          ) : null}
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            {restaurant.ouvert ? <Badge ton="succes">Ouvert</Badge> : <Badge>Fermé</Badge>}
            {restaurant.presence === "commande" && enLigne.length > 0 ? (
              <Badge ton="info">Commande en ligne</Badge>
            ) : null}
            {restaurant.commandes_fermees_jusqu_au ? (
              <Badge ton="alerte">Commandes en ligne suspendues</Badge>
            ) : null}
          </p>
        </BanniereProfil>
        {restaurant.description ? (
          <p className="whitespace-pre-line px-5 pb-5 text-texte-doux">{restaurant.description}</p>
        ) : null}
      </section>

      {qr ? (
        <Alerte ton={qr.commande_possible ? "info" : "alerte"}>
          {qr.commande_possible
            ? `Vous êtes à : ${qr.emplacement}. Commandez ici, le restaurant vous sert sur place.`
            : `Vous êtes à : ${qr.emplacement}. Les commandes à table sont fermées pour le moment : adressez-vous au comptoir.`}
        </Alerte>
      ) : null}

      {commandeEnLigne && sections.length > 0 ? (
        <Link
          href={`/restaurants/${restaurant.slug}/commander`}
          className="inline-flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-marque px-6 py-4 text-lg font-bold text-sur-marque shadow-lg hover:bg-marque-survol focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
        >
          <ShoppingBag className="size-6" aria-hidden />
          Commencer ma commande
        </Link>
      ) : null}

      {donnees.photos.length > 0 ? (
        <ul className="flex gap-3 overflow-x-auto pb-2" aria-label="Photos du restaurant">
          {donnees.photos.map((photo) => (
            <li key={photo.chemin} className="shrink-0">
              <ImagePublique
                chemin={photo.chemin}
                alt={photo.legende ?? ""}
                className="h-36 w-52 rounded-xl"
              />
            </li>
          ))}
        </ul>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <section aria-labelledby="titre-carte" className="flex flex-col gap-4">
          <h2 id="titre-carte" className="text-xl font-semibold">
            La carte
          </h2>
          {sections.length === 0 ? (
            <p className="text-texte-doux">La carte n&apos;est pas encore publiée.</p>
          ) : (
            sections.map((section) => (
              <Carte key={section.id} className="relative">
                {section.fermee ? <VoileBientot place="haut" taille="grande" /> : null}
                <TitreCarte>{section.nom}</TitreCarte>
                {section.description ? (
                  <DescriptionCarte>{section.description}</DescriptionCarte>
                ) : null}
                <ul
                  className="mt-3 divide-y divide-bordure"
                  aria-label={`Produits : ${section.nom}`}
                >
                  {section.produits.map((produit) => (
                    <li key={produit.id} className="relative flex items-center gap-3">
                      <Link
                        href={`/restaurants/${restaurant.slug}/produits/${produit.id}`}
                        className="flex flex-1 items-start gap-3 py-3 hover:text-marque"
                      >
                        <span className="flex flex-1 flex-col">
                          <span className="font-medium">{produit.nom}</span>
                          {produit.description ? (
                            <span className="line-clamp-2 text-sm text-texte-doux">
                              {produit.description}
                            </span>
                          ) : null}
                          <span className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-semibold text-texte">
                              {montant(produit.prix)}
                            </span>
                            {produit.personnalisable ? (
                              <span className="text-texte-doux">Personnalisable</span>
                            ) : null}
                          </span>
                        </span>
                        <ImagePublique chemin={produit.image} className="size-20 rounded-xl" />
                      </Link>
                      {commandeEnLigne ? (
                        <AjoutRapide
                          slug={restaurant.slug}
                          devise={restaurant.devise}
                          produit={produit}
                        />
                      ) : null}
                      {produit.disponible || section.fermee ? null : (
                        <VoileBientot place="droite" className="rounded-xl" />
                      )}
                    </li>
                  ))}
                </ul>
              </Carte>
            ))
          )}
        </section>

        <aside className="flex flex-col gap-4">
          {commandeEnLigne ? (
            <RecapCommande
              slug={restaurant.slug}
              devise={restaurant.devise}
              images={imagesProduits(donnees.produits)}
            />
          ) : null}
          <Carte>
            <TitreCarte>Infos pratiques</TitreCarte>
            <ul className="mt-3 flex flex-col gap-2 text-sm">
              {adresse ? (
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    {adresse}
                    {lienCarte ? (
                      <>
                        {" · "}
                        <a
                          href={lienCarte}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-marque hover:underline"
                        >
                          Voir sur la carte
                        </a>
                      </>
                    ) : null}
                  </span>
                </li>
              ) : null}
              {restaurant.telephone ? (
                <li className="flex items-center gap-2">
                  <Phone className="size-4" aria-hidden />
                  <a
                    href={`tel:${restaurant.telephone.replace(/\s/g, "")}`}
                    className="hover:underline"
                  >
                    {restaurant.telephone}
                  </a>
                </li>
              ) : null}
            </ul>
            {donnees.modes.length > 0 ? (
              <ul className="mt-3 flex flex-col gap-1 text-sm" aria-label="Modes de commande">
                {donnees.modes
                  .filter(
                    ({ mode }, _, tous) =>
                      mode !== "click_collect" || !tous.some((m) => m.mode === "emporter"),
                  )
                  .map((mode) => (
                    <li key={mode.mode}>
                      <span className="font-medium">{LIBELLES_MODES[mode.mode]}</span>
                      {mode.mode === "livraison"
                        ? ` · frais ${montant(mode.frais_livraison)}${mode.minimum_commande ? `, minimum ${montant(mode.minimum_commande)}` : ""}${mode.zone_livraison ? ` · ${mode.zone_livraison}` : ""}`
                        : ""}
                    </li>
                  ))}
              </ul>
            ) : null}
            {donnees.moyens_paiement.length > 0 ? (
              <p className="mt-3 text-sm text-texte-doux">
                Paiement sur place : {donnees.moyens_paiement.join(", ")}.
              </p>
            ) : null}
          </Carte>
          {modeHoraires ? (
            <Carte>
              <TitreCarte className="flex items-center gap-2">
                <Clock className="size-4" aria-hidden />
                Horaires ({LIBELLES_MODES[modeHoraires].toLowerCase()})
              </TitreCarte>
              <table className="mt-3 w-full text-sm" aria-label="Horaires d'ouverture">
                <tbody>
                  {horairesParJour(donnees.horaires, modeHoraires).map((ligne) => (
                    <tr key={ligne.jour}>
                      <th scope="row" className="py-1 text-left font-medium">
                        {ligne.jour}
                      </th>
                      <td className="py-1 text-right text-texte-doux">
                        {ligne.plages.length > 0 ? ligne.plages.join(", ") : "Fermé"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Carte>
          ) : null}
        </aside>
      </div>
      {commandeEnLigne ? <ResumePanier slug={restaurant.slug} devise={restaurant.devise} /> : null}
    </>
  );
}
