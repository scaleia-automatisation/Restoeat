"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { ChampHeure } from "@/components/ui";
import {
  StatutEnregistrement,
  useEnregistrementAuto,
} from "@/components/formulaire/enregistrement-auto";
import { erreurChamp } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CasesJours } from "./formulaire-plage";

/** Une plage de vente existante : jours et heures s'enregistrent dès qu'ils changent. */
export function LignePlageVente({
  plage,
  enregistrer,
  supprimer,
}: {
  plage: { jours: number[]; debut: string; fin: string };
  enregistrer: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  supprimer: () => Promise<void>;
}) {
  // Une heure est incomplète pendant la frappe : elle part quand on quitte le champ.
  const { proprietes, ...enregistrement } = useEnregistrementAuto(enregistrer, { delai: null });
  const { etat } = enregistrement;
  const [depart] = useState(plage);
  const nom = `Plage ${plage.debut} – ${plage.fin}`;
  return (
    <li className="flex items-start justify-between gap-3 rounded-xl border border-bordure p-3">
      <form {...proprietes} className="flex min-w-0 flex-1 flex-col gap-3" aria-label={nom}>
        <CasesJours coches={depart.jours} />
        {erreurChamp(etat, "jours") ? (
          <p className="text-sm text-danger">{erreurChamp(etat, "jours")}</p>
        ) : null}
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-28">
            <ChampHeure
              libelle="De"
              name="debut"
              defaultValue={depart.debut}
              erreur={erreurChamp(etat, "debut")}
            />
          </div>
          <div className="w-28">
            <ChampHeure
              libelle="À"
              name="fin"
              defaultValue={depart.fin}
              erreur={erreurChamp(etat, "fin")}
            />
          </div>
          <StatutEnregistrement {...enregistrement} discret className="pb-3" />
        </div>
      </form>
      <form action={supprimer}>
        <button
          type="submit"
          title="Supprimer"
          aria-label={`Supprimer la plage ${plage.debut} – ${plage.fin}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-bordure text-texte-doux hover:text-danger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
        >
          <Trash2 className="size-5" aria-hidden />
        </button>
      </form>
    </li>
  );
}
