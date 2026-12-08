import { NextResponse, type NextRequest } from "next/server";
import { carteQr, COOKIE_QR } from "@/modules/marketplace/requetes";

function redirectionRelative(chemin: string) {
  return new NextResponse(null, { status: 307, headers: { Location: chemin } });
}

/**
 * QR code d'une table ou d'un chevalet (R13.5) : retient l'emplacement le temps du repas
 * (quatre heures) puis ouvre la carte du restaurant.
 */
export async function GET(
  requete: NextRequest,
  { params }: { params: Promise<{ jeton: string }> },
) {
  const { jeton } = await params;
  const carte = await carteQr(jeton);
  // Redirection relative : l'adresse vue par le serveur (requete.url) peut différer de celle
  // du navigateur (localhost, proxy), et le cookie serait alors posé sur un autre domaine.
  if (!carte) return redirectionRelative("/restaurants?qr=invalide");
  const reponse = redirectionRelative(`/restaurants/${carte.slug}`);
  reponse.cookies.set(COOKIE_QR, jeton, {
    httpOnly: true,
    sameSite: "lax",
    secure: requete.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 4 * 60 * 60,
  });
  return reponse;
}
