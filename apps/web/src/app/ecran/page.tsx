import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { EcranPreparation } from "@/modules/preparation/composants/ecran-preparation";
import { lireFlux } from "@/modules/preparation/flux";

export const metadata: Metadata = { title: "Écran" };

/** Page d'un appareil appairé : il affiche toujours son écran. */
export default async function PageEcranAppareil() {
  const supabase = await creerClientServeur();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) redirect("/appareil");
  const { data: ecran } = await supabase.rpc("mon_ecran");
  if (typeof ecran !== "string") redirect("/appareil?revoque=1");
  const { data, error } = await supabase.rpc("flux_ecran", { ecran });
  if (error || !data) redirect("/appareil?revoque=1");
  return <EcranPreparation initial={lireFlux(data)} />;
}
