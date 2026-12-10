import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DUREE_CODE_MINUTES, masquerEmail } from "@/lib/auth/double-authentification";
import { lireDemande, lireIdentifiantDemande } from "@/lib/auth/inscription";
import { FormulaireCodeInscription } from "@/modules/auth/composants/formulaire-code-inscription";

export const metadata: Metadata = { title: "Code de confirmation" };

export default async function PageCodeInscription() {
  const id = await lireIdentifiantDemande();
  const demande = id ? await lireDemande(id) : null;
  if (!demande) redirect("/inscription?message=demande-expiree");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Confirmez votre adresse</h1>
        <p className="mt-1 text-texte-doux">
          Saisissez le code à 6 chiffres envoyé à <strong>{masquerEmail(demande.email)}</strong>. Il
          est valable {DUREE_CODE_MINUTES} minutes.
        </p>
      </div>
      <FormulaireCodeInscription />
      <p className="text-sm text-texte-doux">
        Pensez à regarder dans les courriers indésirables si l&apos;e-mail n&apos;arrive pas.{" "}
        <Link href="/inscription" className="font-medium text-marque hover:underline">
          Modifier mes informations
        </Link>
      </p>
    </div>
  );
}
