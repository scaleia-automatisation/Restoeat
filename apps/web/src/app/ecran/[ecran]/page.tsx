import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigerUtilisateur } from "@/lib/auth/utilisateur";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { EcranPreparation } from "@/modules/preparation/composants/ecran-preparation";
import { lireFlux } from "@/modules/preparation/flux";

export const metadata: Metadata = { title: "Écran" };

/** Un employé ouvre un écran depuis son compte (Cuisine → Ouvrir). */
export default async function PageEcran({ params }: { params: Promise<{ ecran: string }> }) {
  const { ecran } = await params;
  await exigerUtilisateur(`/ecran/${ecran}`);
  if (!/^[0-9a-f-]{36}$/.test(ecran)) notFound();
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("flux_ecran", { ecran });
  if (error || !data) notFound();
  return <EcranPreparation initial={lireFlux(data)} />;
}
