import Link from "next/link";
import { Bouton, Champ } from "@/components/ui";
import { PERIODES, type Periode } from "@/modules/statistiques/periodes";

/** Choix de la période (R19.1) : raccourcis et période personnalisée. */
export function ChoixPeriode({
  base,
  periode,
  debut,
  fin,
  personnalisee = true,
}: {
  base: string;
  periode: Periode;
  debut: string;
  fin: string;
  personnalisee?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Période" className="flex flex-wrap gap-2 text-sm">
        {(Object.keys(PERIODES) as Periode[])
          .filter((cle) => cle !== "personnalisee")
          .map((cle) => (
            <Link
              key={cle}
              href={`${base}?periode=${cle}`}
              aria-current={cle === periode ? "page" : undefined}
              className={`rounded-xl border px-3 py-2 font-medium ${
                cle === periode ? "border-marque bg-marque text-white" : "border-bordure"
              }`}
            >
              {PERIODES[cle]}
            </Link>
          ))}
      </nav>
      {personnalisee ? (
        <form
          aria-label="Période personnalisée"
          className="flex flex-wrap items-end gap-3"
          action={base}
        >
          <input type="hidden" name="periode" value="personnalisee" />
          <Champ libelle="Du" name="du" type="date" defaultValue={debut} />
          <Champ libelle="Au" name="au" type="date" defaultValue={fin} />
          <Bouton type="submit" variante="secondaire">
            Afficher
          </Bouton>
        </form>
      ) : null}
    </div>
  );
}
