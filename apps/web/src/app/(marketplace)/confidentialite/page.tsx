import type { Metadata } from "next";
import Link from "next/link";
import { PageLegale, Valeur } from "@/modules/legal/composants/page-legale";
import { adresseDonnees, informationsLegales } from "@/modules/legal/requetes";

export const metadata: Metadata = { title: "Politique de confidentialité" };

const CONSERVATION: { donnees: string; duree: string }[] = [
  {
    donnees: "Compte (profil, e-mail)",
    duree: "Tant que le compte existe ; effacé à la suppression",
  },
  {
    donnees: "Coordonnées sur une commande (prénom, téléphone, adresse)",
    duree: "3 ans après la commande, puis effacées",
  },
  {
    donnees: "Fiche client d'un restaurant",
    duree: "3 ans sans commande, puis anonymisée",
  },
  {
    donnees: "Montants, encaissements, tickets, clôtures de caisse",
    duree: "6 ans (obligation comptable), sans coordonnées du client au-delà de 3 ans",
  },
  { donnees: "Journal des actions sensibles", duree: "6 ans" },
  { donnees: "Tentatives de connexion", duree: "90 jours" },
  { donnees: "Demandes liées aux données personnelles", duree: "3 ans après leur clôture" },
  { donnees: "Sauvegardes", duree: "30 jours glissants" },
];

export default async function PageConfidentialite() {
  const infos = await informationsLegales();
  const adresse = adresseDonnees(infos);
  return (
    <PageLegale titre="Politique de confidentialité">
      <p>
        Cette politique explique quelles données Restoeat utilise, pourquoi, combien de temps, et
        comment exercer vos droits. Elle suit la réglementation sur les données personnelles du pays
        de l&apos;utilisateur (par exemple la loi sénégalaise n° 2008-12 et la Commission de
        protection des données personnelles) et le RGPD pour les personnes situées dans l&apos;Union
        européenne.
      </p>
      <h2>1. Qui est responsable ?</h2>
      <ul>
        <li>
          Pour les comptes, la marketplace et les abonnements : {infos.raisonSociale} (
          <Valeur valeur={infos.siege} />
          ).
        </li>
        <li>
          Pour les commandes et le fichier clients d&apos;un restaurant : le restaurant lui-même.
          Restoeat agit alors comme sous-traitant, sur ses instructions.
        </li>
      </ul>
      <h2>2. Données utilisées et finalités</h2>
      <ul>
        <li>
          <strong>Compte</strong> : prénom, nom, e-mail, téléphone facultatif, mot de passe chiffré.
          Pour vous connecter et sécuriser votre compte (contrat).
        </li>
        <li>
          <strong>Commande</strong> : prénom, téléphone, e-mail facultatif, adresse de livraison,
          table, contenu et montant. Pour que le restaurant prépare et remette votre commande
          (contrat).
        </li>
        <li>
          <strong>Fichier clients du restaurant</strong> : coordonnées, préférences, historique.
          Pour le suivi de la clientèle (intérêt légitime du restaurant). Les messages promotionnels
          exigent votre consentement, retirable à tout moment.
        </li>
        <li>
          <strong>Équipe du restaurant</strong> : identité, rôle, actions faites (caisse,
          préparation). Pour la gestion du restaurant et la traçabilité des encaissements
          (obligation légale et intérêt légitime).
        </li>
        <li>
          <strong>Sécurité</strong> : tentatives de connexion, journal des actions sensibles,
          rapports d&apos;erreurs techniques sans donnée personnelle (intérêt légitime).
        </li>
      </ul>
      <p>
        Restoeat ne vend aucune donnée et ne fait pas de publicité ciblée. Aucun paiement de
        commande ne passe par Restoeat.
      </p>
      <h2>3. Destinataires</h2>
      <ul>
        <li>Le restaurant auprès duquel vous commandez, et son équipe habilitée.</li>
        <li>
          Les prestataires techniques de Restoeat : hébergement de l&apos;application (
          <Valeur valeur={infos.hebergeur} />
          ), base de données (
          <Valeur valeur={infos.hebergeurDonnees} />
          ), envoi des e-mails, suivi des erreurs, paiement par carte des abonnements (Stripe).
        </li>
      </ul>
      <p>
        Certains de ces prestataires peuvent traiter des données hors de votre pays. Ces transferts
        sont encadrés par des garanties contractuelles (clauses types) et limités au nécessaire.
      </p>
      <h2>4. Durées de conservation</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-bordure">
              <th className="py-2 pr-4 font-semibold">Données</th>
              <th className="py-2 font-semibold">Durée</th>
            </tr>
          </thead>
          <tbody>
            {CONSERVATION.map((ligne) => (
              <tr key={ligne.donnees} className="border-b border-bordure">
                <td className="py-2 pr-4">{ligne.donnees}</td>
                <td className="py-2">{ligne.duree}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>5. Vos droits</h2>
      <p>
        Vous pouvez accéder à vos données, les corriger, les effacer, vous opposer à un traitement,
        en limiter l&apos;usage et les récupérer dans un format lisible. Depuis votre compte, vous
        pouvez télécharger vos données et supprimer votre compte vous-même :{" "}
        <Link href="/compte/donnees">Mon compte › Mes données</Link>. Sans compte, utilisez le{" "}
        <Link href="/donnees-personnelles">formulaire de demande</Link>
        {adresse ? (
          <>
            {" "}
            ou écrivez à <a href={`mailto:${adresse}`}>{adresse}</a>
          </>
        ) : null}
        . Nous répondons dans un délai d&apos;un mois. Vous pouvez aussi saisir l&apos;autorité de
        protection des données de votre pays.
      </p>
      <h2>6. Sécurité</h2>
      <p>
        Les données de chaque restaurant sont isolées, les échanges sont chiffrés (HTTPS), les mots
        de passe ne sont jamais stockés en clair, les accès de l&apos;équipe Restoeat sont limités,
        protégés par double authentification et journalisés, et les données sont sauvegardées chaque
        jour.
      </p>
      <h2>7. Cookies</h2>
      <p>
        Voir la <Link href="/cookies">page cookies</Link>.
      </p>
    </PageLegale>
  );
}
