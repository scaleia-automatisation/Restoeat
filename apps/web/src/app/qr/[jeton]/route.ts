import { NextResponse, type NextRequest } from "next/server";
import { carteQr, COOKIE_QR } from "@/modules/marketplace/requetes";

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
  if (!carte) {
    return NextResponse.redirect(new URL("/restaurants?qr=invalide", requete.url));
  }
  const reponse = NextResponse.redirect(new URL(`/restaurants/${carte.slug}`, requete.url));
  reponse.cookies.set(COOKIE_QR, jeton, {
    httpOnly: true,
    sameSite: "lax",
    secure: requete.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 4 * 60 * 60,
  });
  return reponse;
}
