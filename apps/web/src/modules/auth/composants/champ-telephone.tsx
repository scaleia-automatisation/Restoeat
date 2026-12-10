"use client";

import { useId } from "react";
import { INDICATIFS_PAYS, PAYS_PAR_DEFAUT } from "@restoeat/shared";
import { cn } from "@/lib/cn";

/** Indicatif du pays et numéro sur la même ligne, avec un seul libellé et un seul message d'erreur. */
export function ChampTelephone({
  paysParDefaut,
  numeroParDefaut,
  erreur,
}: {
  paysParDefaut?: string;
  numeroParDefaut?: string;
  erreur?: string;
}) {
  const id = useId();
  const idErreur = erreur ? `${id}-erreur` : undefined;
  const pays = INDICATIFS_PAYS.some((p) => p.code === paysParDefaut)
    ? paysParDefaut
    : PAYS_PAR_DEFAUT;
  const classeChamp = cn(
    "h-11 min-w-0 rounded-xl border border-bordure bg-surface text-base text-texte",
    "focus:border-marque focus:outline-none focus:ring-4 focus:ring-focus",
    erreur && "border-danger focus:border-danger",
  );
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={`${id}-numero`} className="text-sm font-medium text-texte">
        Numéro de téléphone
      </label>
      <div className="flex gap-2">
        <select
          key={pays}
          name="pays"
          defaultValue={pays}
          aria-label="Indicatif du pays"
          className={cn(classeChamp, "w-[6.75rem] shrink-0 px-2")}
        >
          {INDICATIFS_PAYS.map((p) => (
            // Le drapeau et l'indicatif tiennent dans la case ; le nom du pays reste lisible au survol.
            <option key={p.code} value={p.code} title={p.pays}>
              {`${p.drapeau} ${p.indicatif}`}
            </option>
          ))}
        </select>
        <input
          id={`${id}-numero`}
          name="telephone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="77 123 45 67"
          required
          defaultValue={numeroParDefaut}
          aria-invalid={erreur ? true : undefined}
          aria-describedby={idErreur}
          className={cn(classeChamp, "w-full flex-1 px-3.5 placeholder:text-texte-doux")}
        />
      </div>
      {erreur ? (
        <p id={idErreur} className="text-sm text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
