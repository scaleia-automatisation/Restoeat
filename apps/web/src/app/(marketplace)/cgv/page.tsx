import type { Metadata } from "next";
import Link from "next/link";
import { PageLegale } from "@/modules/legal/composants/page-legale";
import { informationsLegales } from "@/modules/legal/requetes";

export const metadata: Metadata = { title: "Conditions générales de vente" };

export default async function PageCgv() {
  const infos = await informationsLegales();
  return (
    <PageLegale titre="Conditions générales de vente (abonnements restaurants)">
      <p>
        Ces conditions s&apos;appliquent aux abonnements Eatresto souscrits par les restaurants
        (professionnels) auprès de {infos.raisonSociale}. Elles complètent les{" "}
        <Link href="/cgu">conditions générales d&apos;utilisation</Link>.
      </p>
      <h2>1. Formules et essai</h2>
      <ul>
        <li>
          Deux formules sont proposées : Essentiel et Premium. Leur contenu, leurs limites et leur
          prix sont affichés dans l&apos;espace Abonnement du restaurant.
        </li>
        <li>
          Un nouveau restaurant peut bénéficier d&apos;un essai gratuit de 7 jours, en formule
          Essentiel ou Premium au choix, sans carte bancaire. À la fin de l&apos;essai, le
          restaurant garde sa formule ou en change.
        </li>
        <li>
          En cas de passage à la formule inférieure, rien n&apos;est supprimé : ce qui dépasse ses
          limites est conservé mais désactivé.
        </li>
      </ul>
      <h2>2. Prix et paiement</h2>
      <ul>
        <li>
          L&apos;abonnement est facturé chaque mois, par restaurant, dans la devise du restaurant
          (franc CFA ou euro), taxes en plus lorsque la réglementation l&apos;exige.
        </li>
        <li>
          Le paiement se fait par carte bancaire avec renouvellement automatique (abonnements en
          euros), ou manuellement par Mobile Money (Orange Money, Wave) ou virement. Un paiement
          manuel n&apos;est pris en compte qu&apos;après sa confirmation par Eatresto.
        </li>
      </ul>
      <h2>3. Retard de paiement et suspension</h2>
      <p>
        En cas de retard, le restaurant est prévenu dans son espace et dispose d&apos;un délai de
        grâce. Passé ce délai, l&apos;accès peut être suspendu et les commandes en ligne fermées.
        Les données sont conservées et l&apos;accès est rétabli dès le paiement.
      </p>
      <h2>4. Durée et résiliation</h2>
      <p>
        L&apos;abonnement est sans engagement au-delà de la période payée. Le restaurant peut
        résilier à tout moment ; la résiliation prend effet à la fin de la période en cours, sans
        remboursement de la période entamée. Les données de caisse restent disponibles en export
        pendant la durée légale de conservation.
      </p>
      <h2>5. Obligations du restaurant</h2>
      <ul>
        <li>
          Le restaurant est seul responsable de sa carte, de ses prix, des allergènes affichés, de
          ses obligations fiscales et sociales, et de la relation avec ses clients.
        </li>
        <li>
          Il traite les données de ses clients dans le respect de la réglementation (voir la{" "}
          <Link href="/confidentialite">politique de confidentialité</Link>) et n&apos;envoie de
          messages promotionnels qu&apos;aux clients qui y ont consenti.
        </li>
        <li>
          Eatresto n&apos;est pas un logiciel de caisse certifié : le restaurant vérifie les
          exigences fiscales de son pays.
        </li>
      </ul>
      <h2>6. Engagements de Eatresto</h2>
      <p>
        Eatresto héberge les données de manière sécurisée, les sauvegarde chaque jour, isole
        strictement les données de chaque restaurant et assure un support aux heures ouvrées. Sa
        responsabilité est limitée au montant payé par le restaurant au cours des douze derniers
        mois, sauf faute lourde.
      </p>
      <h2>7. Droit applicable</h2>
      <p>
        Ces conditions sont soumises au droit du pays du siège de l&apos;éditeur. Tout litige est
        porté devant les tribunaux compétents de ce siège après une tentative de règlement amiable.
      </p>
    </PageLegale>
  );
}
