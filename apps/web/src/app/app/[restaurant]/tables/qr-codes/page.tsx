import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { Carte, DescriptionCarte } from "@/components/ui";
import { lireEnvPublic } from "@/lib/env";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { BoutonImprimer } from "@/modules/salle/composants/bouton-imprimer";
import { qrCodesSalle } from "@/modules/salle/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "QR codes des tables" };

export default async function PageQrCodes({ params }: { params: Promise<{ restaurant: string }> }) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "parametres.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const fonctionnalites = await fonctionnalitesRestaurant(restaurant.id);
  const premium =
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "tables_chevalets")?.active ??
    false;
  const emplacements = premium ? await qrCodesSalle(restaurant.id) : [];
  const base = lireEnvPublic().NEXT_PUBLIC_APP_URL;
  const codes = await Promise.all(
    emplacements.map(async (e) => ({
      ...e,
      lien: `${base}/qr/${e.jeton}`,
      svg: await QRCode.toString(`${base}/qr/${e.jeton}`, {
        type: "svg",
        margin: 1,
        errorCorrectionLevel: "M",
      }),
    })),
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <Link
            href={`/app/${slug}/tables`}
            className="text-sm font-medium text-marque hover:underline"
          >
            ← Tables et chevalets
          </Link>
          <h1 className="text-2xl font-bold">QR codes des tables</h1>
        </div>
        {codes.length > 0 ? <BoutonImprimer libelle="Imprimer les QR codes" /> : null}
      </div>
      <Carte className="print:hidden">
        <DescriptionCarte>
          Posez chaque QR code sur sa table ou son chevalet. Le client le scanne, voit votre carte
          et commande : la commande arrive en sur place, avec la table déjà choisie. Il paie au
          comptoir ou à table. Votre restaurant doit être visible sur la marketplace et le « sur
          place » activé.
        </DescriptionCarte>
      </Carte>
      {!premium ? (
        <p className="text-texte-doux">Les QR codes sont réservés à la formule Premium.</p>
      ) : codes.length === 0 ? (
        <p className="text-texte-doux">Aucune table ni aucun chevalet actif.</p>
      ) : (
        <ul
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3"
          aria-label="QR codes"
        >
          {codes.map((code) => (
            <li
              key={code.id}
              className="flex break-inside-avoid flex-col items-center gap-2 rounded-2xl border border-bordure bg-white p-4 text-center text-black"
            >
              <p className="text-lg font-bold">{code.libelle}</p>
              {code.detail ? <p className="text-sm">{code.detail}</p> : null}
              <div
                role="img"
                aria-label={`QR code ${code.libelle}`}
                className="w-full max-w-48"
                dangerouslySetInnerHTML={{ __html: code.svg }}
              />
              <p className="text-sm font-medium">Scannez pour commander</p>
              <p className="text-xs">{restaurant.nom}</p>
              <a
                href={code.lien}
                className="text-xs text-marque hover:underline print:hidden"
                target="_blank"
                rel="noopener noreferrer"
              >
                Ouvrir le lien
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
