import { NextResponse, type NextRequest } from "next/server";
import { bornesJournee } from "@/lib/dates";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { contexteRestaurant } from "@/modules/restaurants/requetes";

/** Cellule CSV sûre : guillemets doublés, et pas de formule interprétée par un tableur. */
function cellule(valeur: unknown): string {
  let texte = valeur === null || valeur === undefined ? "" : String(valeur);
  if (/^[=+\-@\t\r]/.test(texte) && !/^-?\d+$/.test(texte)) texte = `'${texte}`;
  return `"${texte.replace(/"/g, '""')}"`;
}

/** Export d'archives (encaissements et clôtures d'une période), réservé à « caisse.cloturer ». */
export async function GET(
  requete: NextRequest,
  { params }: { params: Promise<{ restaurant: string }> },
) {
  const { restaurant: slug } = await params;
  const resultat = await contexteRestaurant(slug);
  if (resultat.etat !== "ok") return new NextResponse("Introuvable", { status: 404 });
  const { restaurant, permissions } = resultat.contexte;
  if (!permissions.includes("caisse.cloturer")) {
    return new NextResponse("Accès refusé", { status: 403 });
  }
  const du = requete.nextUrl.searchParams.get("du") ?? "";
  const au = requete.nextUrl.searchParams.get("au") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(du) || !/^\d{4}-\d{2}-\d{2}$/.test(au) || au < du) {
    return new NextResponse("Période invalide", { status: 400 });
  }
  const debut = bornesJournee(du, restaurant.heureDebutJournee, restaurant.fuseauHoraire);
  const fin = bornesJournee(au, restaurant.heureDebutJournee, restaurant.fuseauHoraire);
  if (!debut || !fin) return new NextResponse("Période invalide", { status: 400 });

  const supabase = await creerClientServeur();
  const [{ data: encaissements }, { data: clotures }] = await Promise.all([
    supabase
      .from("encaissements")
      .select(
        "sequence, enregistre_le, montant, montant_recu, rendu, payeur, reference_externe, motif, empreinte, empreinte_precedente, moyens_paiement(libelle), paiements_commandes(montant, commandes(numero, jour_service))",
      )
      .eq("restaurant_id", restaurant.id)
      .gte("enregistre_le", debut.debut)
      .lt("enregistre_le", fin.fin)
      .order("sequence")
      .limit(50_000),
    supabase
      .from("clotures_caisse")
      .select("sequence, type, periode_debut, periode_fin, totaux, empreinte, empreinte_precedente")
      .eq("restaurant_id", restaurant.id)
      .gte("periode_debut", du)
      .lte("periode_fin", au)
      .order("sequence"),
  ]);

  const lignes: string[] = [];
  lignes.push(`Restoeat — ${restaurant.nom} — archives du ${du} au ${au} (${restaurant.devise})`);
  lignes.push("");
  lignes.push(
    [
      "Séquence",
      "Date",
      "Moyen",
      "Montant",
      "Reçu",
      "Rendu",
      "Commandes",
      "Payeur",
      "Référence",
      "Motif",
      "Empreinte",
      "Empreinte précédente",
    ]
      .map(cellule)
      .join(";"),
  );
  for (const ligne of encaissements ?? []) {
    const commandes = (
      ligne.paiements_commandes as unknown as {
        montant: number;
        commandes: { numero: number; jour_service: string } | null;
      }[]
    )
      .map(
        (part) => `${part.commandes?.jour_service} n°${part.commandes?.numero} (${part.montant})`,
      )
      .join(" + ");
    lignes.push(
      [
        ligne.sequence,
        ligne.enregistre_le,
        (ligne.moyens_paiement as unknown as { libelle: string } | null)?.libelle,
        ligne.montant,
        ligne.montant_recu,
        ligne.rendu,
        commandes,
        ligne.payeur,
        ligne.reference_externe,
        ligne.motif,
        ligne.empreinte,
        ligne.empreinte_precedente,
      ]
        .map(cellule)
        .join(";"),
    );
  }
  lignes.push("");
  lignes.push(
    ["Séquence", "Type", "Du", "Au", "Totaux", "Empreinte", "Empreinte précédente"]
      .map(cellule)
      .join(";"),
  );
  for (const cloture of clotures ?? []) {
    lignes.push(
      [
        cloture.sequence,
        cloture.type,
        cloture.periode_debut,
        cloture.periode_fin,
        JSON.stringify(cloture.totaux),
        cloture.empreinte,
        cloture.empreinte_precedente,
      ]
        .map(cellule)
        .join(";"),
    );
  }
  // BOM UTF-8 : accents corrects à l'ouverture dans Excel. Montants en unités mineures.
  return new NextResponse(`﻿${lignes.join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="restoeat-${restaurant.slug}-${du}-${au}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
