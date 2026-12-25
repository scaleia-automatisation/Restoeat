import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface ChampProps extends InputHTMLAttributes<HTMLInputElement> {
  libelle: string;
  aide?: string;
  /** Affiche l'aide sur la ligne du libellé, en petit, au lieu de sous le champ. */
  aideACote?: boolean;
  erreur?: string;
  /** Élément placé à droite, dans le champ (ex. bouton afficher/masquer le mot de passe). */
  suffixe?: ReactNode;
}

/** Champ de formulaire avec libellé, aide et message d'erreur reliés pour l'accessibilité. */
export const Champ = forwardRef<HTMLInputElement, ChampProps>(function Champ(
  { libelle, aide, aideACote = false, erreur, suffixe, className, id, ...props },
  ref,
) {
  const idAuto = useId();
  const idChamp = id ?? idAuto;
  const aideVisible = Boolean(aide) && (aideACote || !erreur);
  const idDescription =
    [aideVisible && `${idChamp}-aide`, erreur && `${idChamp}-erreur`].filter(Boolean).join(" ") ||
    undefined;
  const saisie = (
    <input
      ref={ref}
      id={idChamp}
      aria-invalid={erreur ? true : undefined}
      aria-describedby={idDescription}
      className={cn(
        "h-11 min-w-0 rounded-xl border border-bordure bg-surface px-3.5 text-base text-texte",
        "placeholder:text-texte-doux focus:border-marque focus:outline-none focus:ring-4 focus:ring-focus",
        erreur && "border-danger focus:border-danger",
        suffixe && "w-full pr-12",
        className,
      )}
      {...props}
    />
  );
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <label htmlFor={idChamp} className="text-sm font-medium text-texte">
          {libelle}
        </label>
        {aideVisible && aideACote ? (
          <span id={`${idChamp}-aide`} className="text-xs text-texte-doux">
            {aide}
          </span>
        ) : null}
      </div>
      {suffixe ? (
        <div className="relative">
          {saisie}
          <div className="absolute inset-y-0 right-0 flex items-center pr-1.5">{suffixe}</div>
        </div>
      ) : (
        saisie
      )}
      {erreur ? (
        <p id={`${idChamp}-erreur`} className="text-sm text-danger">
          {erreur}
        </p>
      ) : aideVisible && !aideACote ? (
        <p id={`${idChamp}-aide`} className="text-sm text-texte-doux">
          {aide}
        </p>
      ) : null}
    </div>
  );
});
