import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_BORNE, slugBorne } from "@/modules/borne/requetes";

/**
 * Active cet appareil comme borne du restaurant (R17.23), pour un an, puis ouvre la borne.
 * Redirection relative : l'adresse vue par le serveur peut différer de celle du navigateur.
 */
export async function GET(
  requete: NextRequest,
  { params }: { params: Promise<{ jeton: string }> },
) {
  const { jeton } = await params;
  const slug = await slugBorne(jeton);
  const reponse = new NextResponse(null, {
    status: 307,
    headers: { Location: slug ? `/restaurants/${slug}/commander?borne=1` : "/restaurants" },
  });
  if (slug) {
    reponse.cookies.set(COOKIE_BORNE, jeton, {
      httpOnly: true,
      sameSite: "lax",
      secure: requete.nextUrl.protocol === "https:",
      path: "/",
      maxAge: 365 * 24 * 60 * 60,
    });
  }
  return reponse;
}
