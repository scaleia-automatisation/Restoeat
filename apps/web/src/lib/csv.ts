import { NextResponse } from "next/server";

/** Cellule CSV sûre : guillemets doublés, et pas de formule interprétée par un tableur. */
export function celluleCsv(valeur: unknown): string {
  let texte = valeur === null || valeur === undefined ? "" : String(valeur);
  if (/^[=+\-@\t\r]/.test(texte) && !/^-?\d+$/.test(texte)) texte = `'${texte}`;
  return `"${texte.replace(/"/g, '""')}"`;
}

export function ligneCsv(valeurs: unknown[]): string {
  return valeurs.map(celluleCsv).join(";");
}

/** Réponse CSV téléchargeable. BOM UTF-8 : accents corrects à l'ouverture dans Excel. */
export function reponseCsv(lignes: string[], nomFichier: string): NextResponse {
  return new NextResponse(`﻿${lignes.join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nomFichier}"`,
      "Cache-Control": "no-store",
    },
  });
}
