const comparateur = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

/**
 * Tables dans l'ordre naturel de leur nom : 1, 2, 9, 10, puis T1, T2, T10, puis Terrasse.
 * PostgreSQL trie le nom comme du texte (10 avant 9), d'où ce tri côté serveur web.
 * À nom équivalent, l'ordre d'origine est conservé. La liste reçue n'est pas modifiée.
 */
export function trierTables<T extends { nom: string }>(tables: readonly T[]): T[] {
  return [...tables].sort((a, b) => comparateur.compare(a.nom.trim(), b.nom.trim()));
}
