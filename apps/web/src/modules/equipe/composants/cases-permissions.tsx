"use client";

import { useState } from "react";
import { LIBELLES_PERMISSIONS, PERMISSIONS, type Permission } from "@restoeat/shared";
import { Bouton } from "@/components/ui";
import { cn } from "@/lib/cn";

/**
 * Toutes les permissions en cases à cocher, avec « Tout cocher » et « Tout décocher ».
 * Champs envoyés : « affichees » (cases modifiables) et « permissions » (cases cochées).
 */
export function CasesPermissions({
  attribuables,
  initiales,
  permissionsRole,
}: {
  /** Seules les permissions que l'utilisateur possède lui-même peuvent être données. */
  attribuables: Permission[];
  initiales: Permission[];
  /**
   * Permissions du rôle de la personne : signale les différences et propose d'y revenir.
   * Les permissions non attribuables sont alors montrées aussi, mais bloquées.
   */
  permissionsRole?: Permission[];
}) {
  const [cochees, setCochees] = useState(() => new Set(initiales));
  const modifiables = new Set(attribuables);
  const duRole = permissionsRole ? new Set(permissionsRole) : null;
  const visibles = PERMISSIONS.filter((permission) => duRole || modifiables.has(permission));
  const nombre = visibles.filter((permission) => cochees.has(permission)).length;

  /** Applique un choix à toutes les cases modifiables ; les cases bloquées ne bougent pas. */
  function appliquer(choix: (permission: Permission) => boolean) {
    setCochees(
      (avant) =>
        new Set(
          PERMISSIONS.filter((permission) =>
            modifiables.has(permission) ? choix(permission) : avant.has(permission),
          ),
        ),
    );
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">
        Permissions{" "}
        <span className="font-normal text-texte-doux" aria-live="polite">
          ({nombre} sur {visibles.length})
        </span>
      </legend>
      <div className="flex flex-wrap gap-2">
        <Bouton variante="secondaire" onClick={() => appliquer(() => true)}>
          Tout cocher
        </Bouton>
        <Bouton variante="secondaire" onClick={() => appliquer(() => false)}>
          Tout décocher
        </Bouton>
        {duRole ? (
          <Bouton
            variante="secondaire"
            onClick={() => appliquer((permission) => duRole.has(permission))}
          >
            Comme son rôle
          </Bouton>
        ) : null}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {visibles.map((permission) => {
          const cochee = cochees.has(permission);
          const modifiable = modifiables.has(permission);
          const difference = duRole && duRole.has(permission) !== cochee;
          return (
            <label
              key={permission}
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-xl border border-bordure px-3 py-2 text-sm",
                modifiable ? "cursor-pointer hover:bg-surface-relief" : "opacity-60",
                cochee && "border-marque bg-surface-relief",
              )}
            >
              <input
                type="checkbox"
                name="permissions"
                value={permission}
                checked={cochee}
                disabled={!modifiable}
                onChange={(evenement) => {
                  const { checked } = evenement.target;
                  setCochees((avant) => {
                    const apres = new Set(avant);
                    if (checked) apres.add(permission);
                    else apres.delete(permission);
                    return apres;
                  });
                }}
                className="size-5 shrink-0 accent-marque"
              />
              <span className="min-w-0 flex-1">{LIBELLES_PERMISSIONS[permission]}</span>
              {modifiable ? (
                <input type="hidden" name="affichees" value={permission} />
              ) : (
                <span className="text-xs text-texte-doux">Vous ne l&apos;avez pas</span>
              )}
              {difference ? (
                <span className="text-xs font-medium text-texte-doux">
                  {cochee ? "Ajoutée" : "Retirée"}
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
