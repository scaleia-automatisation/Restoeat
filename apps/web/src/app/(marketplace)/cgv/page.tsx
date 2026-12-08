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
        Ces conditions s&apos;appliquent aux abonnements Restoeat souscrits par les restaurants
        (professionnels) auprès de {infos.raisonSociale}. Elles complètent les{" "}
        <Link href="/cgu">conditions générales d&apos;utilisation</Link>.
      </p>
      <h2>1. Formules et essai</h2>
      <ul>
        <li>
          Trois formules sont proposées : Essentielle, Pro et Premium. Leur contenu et leur prix
          sont affichés dans l&apos;espace Abonnement du restaurant.
        </li>
        <li>
          Tout nouveau restaurant bénéficie d&apos;un essai gratuit de la formule Premium, sans
          engagement. À la fin de l&apos;essai, le restaurant choisit sa formule.
        </li>
      </ul>
      <h2>2. Prix et paiement</h2>
      <ul>
        <li>
          Les prix sont indiqués dans la devise du restaurant (franc CFA ou euro), par mois ou par
          an, hors taxes lorsque la réglementation l&apos;exige.
        </li>
        <li>
          Le paiement se fait par Mobile Money (Orange Money, Wave), par virement, ou par carte
          bancaire pour les abonnements en euros. Un paiement manuel est validé par Restoeat dès
          réception.
        </li>
        <li>
          L&apos;abonnement est payable d&apos;avance pour chaque période. Un changement de formule
          prend effet immédiatement ; l&apos;écart de prix est ajusté sur la période suivante.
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
          Restoeat n&apos;est pas un logiciel de caisse certifié : le restaurant vérifie les
          exigences fiscales de son pays.
        </li>
      </ul>
      <h2>6. Engagements de Restoeat</h2>
      <p>
        Restoeat héberge les données de manière sécurisée, les sauvegarde chaque jour, isole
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
