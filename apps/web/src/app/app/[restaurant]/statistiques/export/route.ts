import { NextResponse, type NextRequest } from "next/server";
import { ligneCsv, reponseCsv } from "@/lib/csv";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { contexteRestaurant } from "@/modules/restaurants/requetes";

/** Export CSV des commandes d'une période (R19.4, Premium), réservé à « statistiques.voir ». */
export async function GET(
  requete: NextRequest,
  { params }: { params: Promise<{ restaurant: string }> },
) {
  const { restaurant: slug } = await params;
  const resultat = await contexteRestaurant(slug);
  if (resultat.etat !== "ok") return new NextResponse("Introuvable", { status: 404 });
  const { restaurant, permissions } = resultat.contexte;
  if (!(permissions as string[]).includes("statistiques.voir")) {
    return new NextResponse("Accès refusé", { status: 403 });
  }
  const du = requete.nextUrl.searchParams.get("du") ?? "";
  const au = requete.nextUrl.searchParams.get("au") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(du) || !/^\d{4}-\d{2}-\d{2}$/.test(au) || au < du) {
    return new NextResponse("Période invalide", { status: 400 });
  }
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("export_commandes", {
    restaurant: restaurant.id,
    debut: du,
    fin: au,
  });
  if (error) {
    return new NextResponse(error.code === "42501" ? error.message : "Export impossible", {
      status: error.code === "42501" ? 403 : 400,
    });
  }
  const lignes = [
    ligneCsv([`Eatresto — ${restaurant.nom} — commandes du ${du} au ${au} (${restaurant.devise})`]),
    ligneCsv([
      "Journée",
      "Numéro",
      "Date",
      "Mode",
      "Origine",
      "Statut",
      "Paiement",
      "Client",
      "Emplacement",
      "Total",
      "Payé",
      "Articles",
    ]),
    ...((data ?? []) as Record<string, unknown>[]).map((c) =>
      ligneCsv([
        c.jour_service,
        c.numero_affiche,
        c.cree_le,
        c.mode === "click_collect" ? "emporter" : c.mode,
        c.origine,
        c.statut,
        c.statut_paiement,
        c.client,
        c.emplacement,
        c.total,
        c.montant_paye,
        c.articles,
      ]),
    ),
  ];
  return reponseCsv(lignes, `restoeat-${restaurant.slug}-commandes-${du}-${au}.csv`);
}
