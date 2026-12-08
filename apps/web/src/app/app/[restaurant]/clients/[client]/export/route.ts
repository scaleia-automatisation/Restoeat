import { NextResponse } from "next/server";
import { ficheClient } from "@/modules/clients/requetes";
import { contexteRestaurant } from "@/modules/restaurants/requetes";

/** Export des données d'un client à sa demande (R16.3), réservé à « clients.gerer ». */
export async function GET(
  _requete: Request,
  { params }: { params: Promise<{ restaurant: string; client: string }> },
) {
  const { restaurant: slug, client: clientId } = await params;
  const resultat = await contexteRestaurant(slug);
  if (resultat.etat !== "ok") return new NextResponse("Introuvable", { status: 404 });
  const { restaurant, permissions } = resultat.contexte;
  if (!(permissions as string[]).includes("clients.gerer")) {
    return new NextResponse("Accès refusé", { status: 403 });
  }
  const fiche = await ficheClient(clientId);
  if (!fiche || fiche.restaurant_id !== restaurant.id) {
    return new NextResponse("Introuvable", { status: 404 });
  }
  // L'identifiant interne du restaurant n'apporte rien au client.
  const donnees = { ...fiche, restaurant_id: undefined };
  return new NextResponse(
    JSON.stringify(
      { restaurant: restaurant.nom, exporte_le: new Date().toISOString(), client: donnees },
      null,
      2,
    ),
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="client-${fiche.id}.json"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
