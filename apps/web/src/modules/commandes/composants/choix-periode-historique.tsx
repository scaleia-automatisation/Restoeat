import Link from "next/link";
import { Bouton, Champ } from "@/components/ui";
import { decalerJour } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { PeriodeHistorique } from "@/modules/commandes/historique";

/** Gros boutons pour les périodes courantes, puis une date ou deux dates au choix. */
export function ChoixPeriodeHistorique({
  base,
  periode,
  aujourdhui,
}: {
  base: string;
  periode: PeriodeHistorique;
  aujourdhui: string;
}) {
  const jourActif = (jour: string) => periode.vue === "jour" && periode.debut === jour;
  const hier = decalerJour(aujourdhui, -1);
  const avantHier = decalerJour(aujourdhui, -2);
  const raccourcis = [
    { libelle: "Aujourd'hui", adresse: base, actif: jourActif(aujourdhui) },
    { libelle: "Hier", adresse: `${base}?jour=${hier}`, actif: jourActif(hier) },
    { libelle: "Avant-hier", adresse: `${base}?jour=${avantHier}`, actif: jourActif(avantHier) },
    { libelle: "Semaine", adresse: `${base}?vue=semaine`, actif: periode.vue === "semaine" },
    { libelle: "Mois", adresse: `${base}?vue=mois`, actif: periode.vue === "mois" },
  ];
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Période" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {raccourcis.map(({ libelle, adresse, actif }) => (
          <Link
            key={libelle}
            href={adresse}
            aria-current={actif ? "page" : undefined}
            className={cn(
              "flex h-14 items-center last:col-span-2 sm:last:col-span-1 justify-center rounded-xl border px-3 text-base font-semibold",
              actif
                ? "border-marque bg-marque text-sur-marque"
                : "border-bordure bg-surface hover:bg-surface-relief",
            )}
          >
            {libelle}
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <form
          key={`jour-${periode.debut}`}
          action={base}
          aria-label="Choisir une date"
          className="flex items-end gap-2"
        >
          <Champ
            libelle="Choisir une date"
            name="jour"
            type="date"
            required
            max={aujourdhui}
            defaultValue={periode.vue === "jour" ? periode.debut : undefined}
          />
          <Bouton type="submit" variante="secondaire">
            Voir
          </Bouton>
        </form>
        <form
          key={`dates-${periode.debut}-${periode.fin}`}
          action={base}
          aria-label="D'une date à une autre"
          className="flex flex-wrap items-end gap-2"
        >
          <input type="hidden" name="vue" value="dates" />
          <Champ
            libelle="Du"
            name="du"
            type="date"
            required
            max={aujourdhui}
            defaultValue={periode.debut}
          />
          <Champ
            libelle="Au"
            name="au"
            type="date"
            required
            max={aujourdhui}
            defaultValue={periode.fin}
          />
          <Bouton type="submit" variante="secondaire">
            Voir
          </Bouton>
        </form>
      </div>
    </div>
  );
}
