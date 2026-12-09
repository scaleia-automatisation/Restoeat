import type { Metadata } from "next";
import { PageLegale, Valeur } from "@/modules/legal/composants/page-legale";
import { informationsLegales } from "@/modules/legal/requetes";

export const metadata: Metadata = { title: "Mentions légales" };

export default async function PageMentionsLegales() {
  const infos = await informationsLegales();
  return (
    <PageLegale titre="Mentions légales">
      <h2>Éditeur</h2>
      <ul>
        <li>
          Raison sociale : <Valeur valeur={infos.raisonSociale} />
        </li>
        <li>
          Forme juridique : <Valeur valeur={infos.formeJuridique} />
          {infos.capital ? `, au capital de ${infos.capital}` : null}
        </li>
        <li>
          Siège : <Valeur valeur={infos.siege} />
        </li>
        <li>
          Registre du commerce : <Valeur valeur={infos.registre} />
        </li>
        <li>
          Identifiant fiscal : <Valeur valeur={infos.identifiantFiscal} />
        </li>
        <li>
          Directeur de la publication : <Valeur valeur={infos.directeurPublication} />
        </li>
        <li>
          Contact :{" "}
          {(infos.emailContact ?? infos.contactSupport.email) ? (
            <a href={`mailto:${infos.emailContact ?? infos.contactSupport.email}`}>
              {infos.emailContact ?? infos.contactSupport.email}
            </a>
          ) : (
            <Valeur valeur={null} />
          )}
          {infos.contactSupport.telephone ? ` · ${infos.contactSupport.telephone}` : null}
        </li>
      </ul>
      <h2>Hébergement</h2>
      <ul>
        <li>
          Application : <Valeur valeur={infos.hebergeur} />
        </li>
        <li>
          Base de données et fichiers : <Valeur valeur={infos.hebergeurDonnees} />
        </li>
      </ul>
      <h2>Restaurants présents sur la marketplace</h2>
      <p>
        Chaque restaurant présenté sur Eatresto est une entreprise indépendante. Il est seul
        responsable de sa carte, de ses prix, de la préparation, de la livraison éventuelle et de
        l&apos;encaissement de ses commandes. Eatresto fournit l&apos;outil de commande et
        n&apos;intervient pas dans le paiement.
      </p>
      <h2>Propriété intellectuelle</h2>
      <p>
        Le logiciel Eatresto, sa marque et ses contenus sont protégés. Les photos, logos et textes
        des restaurants restent la propriété de chaque restaurant, qui garantit en avoir les droits.
      </p>
    </PageLegale>
  );
}
