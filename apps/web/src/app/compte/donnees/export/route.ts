import { NextResponse } from "next/server";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { creerClientServeur } from "@/lib/supabase/serveur";

/** Téléchargement de toutes mes données au format JSON (droit d'accès et de portabilité). */
export async function GET() {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) {
    return new NextResponse(null, {
      status: 307,
      headers: { Location: "/connexion?suivant=/compte/donnees" },
    });
  }
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("mes_donnees");
  if (error) return NextResponse.json({ erreur: "Export impossible" }, { status: 503 });
  const jour = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="mes-donnees-restoeat-${jour}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
