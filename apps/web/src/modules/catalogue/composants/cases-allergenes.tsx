import { ALLERGENES, normaliserAllergenes } from "@restoeat/shared";
import { CaseACocher } from "./case-a-cocher";

/** Une case par allergène réglementaire, sur deux lignes en grand écran. */
export function CasesAllergenes({ coches, erreur }: { coches: string[]; erreur?: string }) {
  const presents = normaliserAllergenes(coches);
  // Un allergène hors liste, saisi avant les cases, reste coché tant qu'on ne le retire pas.
  const autres = presents.filter((nom) => !(ALLERGENES as readonly string[]).includes(nom));
  return (
    <fieldset>
      <legend className="text-sm font-medium">Allergènes</legend>
      <p className="mt-1 text-sm text-texte-doux">Cochez ceux que contient le produit.</p>
      <div className="mt-2 grid grid-cols-2 gap-x-3 sm:grid-cols-4 xl:grid-cols-7">
        {[...ALLERGENES, ...autres].map((nom) => (
          <div key={nom} className="py-2">
            <CaseACocher
              libelle={nom.charAt(0).toUpperCase() + nom.slice(1)}
              name="allergenes"
              value={nom}
              defaultChecked={presents.includes(nom)}
            />
          </div>
        ))}
      </div>
      {erreur ? <p className="text-sm text-danger">{erreur}</p> : null}
    </fieldset>
  );
}
