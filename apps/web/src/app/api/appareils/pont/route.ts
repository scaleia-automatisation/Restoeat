import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { schemaCodeAppairage } from "@restoeat/shared";
import { lireEnvPublic } from "@/lib/env";
import { adresseIp } from "@/lib/requete";
import { creerClientAdmin } from "@/lib/supabase/admin";
import { creerCompteAppareil } from "@/modules/preparation/compte-appareil";

/**
 * Appairage du Print Bridge (SECURITY.md §3.3) : le programme installé sur l'ordinateur de la
 * caisse envoie le code affiché dans l'espace restaurant. Le code est vérifié en base (usage
 * unique, 10 minutes, 10 essais par adresse), puis un compte technique limité est créé.
 * La réponse contient seulement la session de ce compte : jamais la clé secrète.
 */
export async function POST(requete: Request) {
  let corps: unknown;
  try {
    corps = await requete.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Requête invalide." }, { status: 400 });
  }
  const analyse = schemaCodeAppairage.safeParse(
    typeof corps === "object" && corps !== null ? (corps as { code?: unknown }).code : undefined,
  );
  if (!analyse.success) {
    return NextResponse.json(
      { ok: false, message: "Le code compte 8 caractères (lettres et chiffres)." },
      { status: 400 },
    );
  }
  const admin = creerClientAdmin();
  const { data, error } = await admin.rpc("utiliser_code_appairage", {
    code: analyse.data,
    origine: (await adresseIp()) ?? "inconnue",
    type_attendu: "pont_impression",
  });
  const resultat = data as
    { ok: false; message: string } | { ok: true; appareil: string; restaurant: string } | null;
  if (error || !resultat) {
    return NextResponse.json(
      { ok: false, message: "Appairage impossible. Réessayez." },
      { status: 503 },
    );
  }
  if (!resultat.ok) {
    return NextResponse.json({ ok: false, message: resultat.message }, { status: 400 });
  }
  const compte = await creerCompteAppareil(admin, resultat.appareil, "Print Bridge");
  if (!compte) {
    return NextResponse.json(
      { ok: false, message: "Appairage impossible. Réessayez." },
      { status: 503 },
    );
  }
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = lireEnvPublic();
  const client = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: erreurConnexion } = await client.auth.signInWithPassword({
    email: compte.email,
    password: compte.motDePasse,
  });
  if (erreurConnexion || !session.session) {
    return NextResponse.json(
      { ok: false, message: "Appairage impossible. Réessayez." },
      { status: 503 },
    );
  }
  return NextResponse.json(
    {
      ok: true,
      appareil: resultat.appareil,
      restaurant: resultat.restaurant,
      supabaseUrl: NEXT_PUBLIC_SUPABASE_URL,
      clePublique: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      accessToken: session.session.access_token,
      refreshToken: session.session.refresh_token,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
