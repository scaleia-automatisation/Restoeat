import { forwardRef, useId, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface SelectionProps extends SelectHTMLAttributes<HTMLSelectElement> {
  libelle: string;
  aide?: string;
  erreur?: string;
  options: readonly { valeur: string; libelle: string }[];
}

/** Liste déroulante avec libellé, aide et message d'erreur reliés pour l'accessibilité. */
export const Selection = forwardRef<HTMLSelectElement, SelectionProps>(function Selection(
  { libelle, aide, erreur, options, className, id, ...props },
  ref,
) {
  const idAuto = useId();
  const idChamp = id ?? idAuto;
  const idDescription = erreur ? `${idChamp}-erreur` : aide ? `${idChamp}-aide` : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={idChamp} className="text-sm font-medium text-texte">
        {libelle}
      </label>
      {/* La clé remonte la liste quand la valeur par défaut change : React 19 réinitialise
          le formulaire après une action, et un <select> reviendrait sinon à sa première valeur. */}
      <select
        key={props.defaultValue === undefined ? undefined : String(props.defaultValue)}
        ref={ref}
        id={idChamp}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={idDescription}
        className={cn(
          "h-11 w-full min-w-0 rounded-xl border border-bordure bg-surface px-3 text-base text-texte",
          "focus:border-marque focus:outline-none focus:ring-4 focus:ring-focus",
          erreur && "border-danger focus:border-danger",
          className,
        )}
        {...props}
      >
        {options.map((option) => (
          <option key={option.valeur} value={option.valeur}>
            {option.libelle}
          </option>
        ))}
      </select>
      {erreur ? (
        <p id={idDescription} className="text-sm text-danger">
          {erreur}
        </p>
      ) : aide ? (
        <p id={idDescription} className="text-sm text-texte-doux">
          {aide}
        </p>
      ) : null}
    </div>
  );
});
