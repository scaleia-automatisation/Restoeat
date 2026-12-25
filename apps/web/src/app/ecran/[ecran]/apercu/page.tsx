import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigerUtilisateur } from "@/lib/auth/utilisateur";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { EcranEnApercu } from "@/modules/preparation/composants/ecran";
import { lireFlux } from "@/modules/preparation/flux";

export const metadata: Metadata = { title: "Aperçu de l'écran" };

/** Contenu de la fenêtre « Aperçu » : l'écran comme sur son appareil, en lecture seule (R12.5). */
export default async function PageApercuEcran({ params }: { params: Promise<{ ecran: string }> }) {
  const { ecran } = await params;
  await exigerUtilisateur(`/ecran/${ecran}`);
  if (!/^[0-9a-f-]{36}$/.test(ecran)) notFound();
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("flux_ecran", { ecran });
  if (error || !data) notFound();
  return <EcranEnApercu initial={lireFlux(data)} />;
}
