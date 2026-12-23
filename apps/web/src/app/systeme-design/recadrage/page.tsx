import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Carte, TitreCarte } from "@/components/ui";
import { DemoRecadrage } from "./demo-recadrage";

export const metadata: Metadata = { title: "Recadrage", robots: { index: false } };

/** Formulaire de la vitrine sans base de données, pour les tests. Désactivé en production. */
export default function PageRecadrage() {
  if (process.env.NODE_ENV === "production" && process.env.RESTOEAT_VITRINE_DESIGN !== "1") {
    notFound();
  }
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-10 sm:px-6">
      <Carte>
        <TitreCarte>Votre vitrine</TitreCarte>
        <div className="mt-4">
          <DemoRecadrage />
        </div>
      </Carte>
    </main>
  );
}
