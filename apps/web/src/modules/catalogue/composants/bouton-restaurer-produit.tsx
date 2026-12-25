"use client";

import { useFormStatus } from "react-dom";
import { ArchiveRestore } from "lucide-react";
import { Bouton } from "@/components/ui";

function Envoi({ nom }: { nom: string }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" enCours={pending} aria-label={`Restaurer ${nom}`}>
      {pending ? null : <ArchiveRestore className="size-4" aria-hidden />}
      Restaurer
    </Bouton>
  );
}

/** Remet un produit archivé en vente. */
export function BoutonRestaurerProduit({
  nom,
  restaurer,
}: {
  nom: string;
  restaurer: () => Promise<void>;
}) {
  return (
    <form action={restaurer} className="shrink-0">
      <Envoi nom={nom} />
    </form>
  );
}
