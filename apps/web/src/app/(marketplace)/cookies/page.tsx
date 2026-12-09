import type { Metadata } from "next";
import { ChoixCookies } from "@/modules/legal/composants/choix-cookies";
import { PageLegale } from "@/modules/legal/composants/page-legale";

export const metadata: Metadata = { title: "Cookies" };

const COOKIES: { nom: string; role: string; duree: string }[] = [
  {
    nom: "Session (sb-…)",
    role: "Vous garder connecté de façon sécurisée",
    duree: "Session, renouvelée",
  },
  { nom: "restoeat_theme", role: "Mémoriser le thème clair ou sombre", duree: "1 an" },
  {
    nom: "restoeat_qr",
    role: "Retenir la table scannée pour une commande sur place",
    duree: "4 heures",
  },
  { nom: "restoeat_consentement", role: "Mémoriser votre choix sur cette page", duree: "6 mois" },
];

export default function PageCookies() {
  const suiviErreursPossible = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN);
  return (
    <PageLegale titre="Cookies et consentement">
      <p>
        Eatresto n&apos;utilise ni cookie publicitaire, ni mesure d&apos;audience, ni réseau social.
        Les cookies ci-dessous sont nécessaires au fonctionnement du service et ne demandent pas de
        consentement. Le panier et les préférences d&apos;affichage sont gardés dans votre
        navigateur (stockage local) et ne sont pas transmis.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-bordure">
              <th className="py-2 pr-4 font-semibold">Cookie</th>
              <th className="py-2 pr-4 font-semibold">Rôle</th>
              <th className="py-2 font-semibold">Durée</th>
            </tr>
          </thead>
          <tbody>
            {COOKIES.map((cookie) => (
              <tr key={cookie.nom} className="border-b border-bordure">
                <td className="py-2 pr-4 font-mono text-xs">{cookie.nom}</td>
                <td className="py-2 pr-4">{cookie.role}</td>
                <td className="py-2">{cookie.duree}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Rapports d&apos;erreurs (facultatif)</h2>
      <p>
        Avec votre accord, votre navigateur peut nous envoyer un rapport technique lorsqu&apos;une
        page plante, pour que nous corrigions le problème. Ce rapport ne contient ni votre nom, ni
        vos coordonnées, ni le contenu de vos commandes, et ne dépose aucun cookie.
      </p>
      {suiviErreursPossible ? (
        <ChoixCookies />
      ) : (
        <p className="text-sm text-texte-doux">
          Les rapports d&apos;erreurs du navigateur ne sont pas activés actuellement : il n&apos;y a
          aucun choix à faire.
        </p>
      )}
    </PageLegale>
  );
}
