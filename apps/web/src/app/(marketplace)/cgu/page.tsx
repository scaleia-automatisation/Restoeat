import type { Metadata } from "next";
import Link from "next/link";
import { PageLegale } from "@/modules/legal/composants/page-legale";
import { informationsLegales } from "@/modules/legal/requetes";

export const metadata: Metadata = { title: "Conditions générales d'utilisation" };

export default async function PageCgu() {
  const infos = await informationsLegales();
  return (
    <PageLegale titre="Conditions générales d'utilisation">
      <p>
        Les présentes conditions encadrent l&apos;utilisation de Restoeat, édité par{" "}
        {infos.raisonSociale}, par toute personne : client qui commande auprès d&apos;un restaurant,
        membre de l&apos;équipe d&apos;un restaurant, ou visiteur. Créer un compte ou passer une
        commande vaut acceptation de ces conditions.
      </p>
      <h2>1. Le service</h2>
      <p>
        Restoeat permet aux restaurants de gérer leurs commandes (caisse, cuisine, écrans,
        impression) et de recevoir des commandes en ligne ou par QR code. Les clients consultent les
        cartes, passent commande et suivent leur commande. Le paiement d&apos;une commande se fait
        directement au restaurant ou à la livraison : Restoeat n&apos;encaisse jamais l&apos;argent
        des clients.
      </p>
      <h2>2. Compte</h2>
      <ul>
        <li>Les informations du compte doivent être exactes et tenues à jour.</li>
        <li>
          Le mot de passe est personnel. Toute action faite avec un compte est réputée faite par son
          titulaire. Signalez sans attendre toute utilisation suspecte.
        </li>
        <li>
          Les comptes de l&apos;équipe Restoeat sont protégés par une double authentification.
        </li>
        <li>
          Vous pouvez supprimer votre compte à tout moment depuis{" "}
          <Link href="/compte/donnees">Mon compte › Mes données</Link>.
        </li>
      </ul>
      <h2>3. Commandes</h2>
      <ul>
        <li>
          Une commande est un engagement envers le restaurant, qui en fixe les prix, les délais et
          les conditions. Le restaurant peut refuser ou annuler une commande (rupture, fermeture).
        </li>
        <li>
          Le temps de préparation affiché est une estimation. Les réclamations sur un plat, un prix
          ou une livraison s&apos;adressent au restaurant.
        </li>
        <li>
          Les commandes répétées sans être récupérées ou les fausses commandes peuvent entraîner le
          blocage du compte ou du numéro de téléphone.
        </li>
      </ul>
      <h2>4. Usages interdits</h2>
      <p>
        Il est interdit de contourner les protections du service, d&apos;accéder aux données
        d&apos;un autre restaurant ou client, de publier des contenus illicites ou trompeurs, ou de
        perturber le fonctionnement du service (envois massifs, robots).
      </p>
      <h2>5. Disponibilité et responsabilité</h2>
      <p>
        Restoeat met tout en œuvre pour que le service soit disponible et sécurisé, sans pouvoir
        garantir une absence totale d&apos;interruption. Restoeat n&apos;est pas responsable des
        prestations des restaurants (repas, livraison, encaissement).
      </p>
      <h2>6. Données personnelles</h2>
      <p>
        Le traitement de vos données est décrit dans la{" "}
        <Link href="/confidentialite">politique de confidentialité</Link>.
      </p>
      <h2>7. Modification des conditions</h2>
      <p>
        En cas de modification importante, la nouvelle version vous est présentée à votre prochaine
        connexion et doit être acceptée pour continuer à utiliser le service.
      </p>
      <h2>8. Droit applicable</h2>
      <p>
        Ces conditions sont soumises au droit du pays du siège de l&apos;éditeur. À défaut
        d&apos;accord amiable, le litige est porté devant les tribunaux compétents de ce siège, sous
        réserve des règles protectrices du consommateur de son pays de résidence.
      </p>
    </PageLegale>
  );
}
