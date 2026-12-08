// Stockage Supabase « images » pour les scripts de données de test (clé secrète, jamais affichée).
import { readFileSync } from "node:fs";

export const BUCKET_IMAGES = "images";

function entetes(config, extra = {}) {
  return { apikey: config.cleSecrete, Authorization: `Bearer ${config.cleSecrete}`, ...extra };
}

/** Supprime tous les fichiers du dossier d'un restaurant (sous-dossiers compris). */
export async function viderDossier(config, dossier) {
  const chemins = [];
  const aLire = [dossier];
  while (aLire.length) {
    const prefixe = aLire.pop();
    const reponse = await fetch(`${config.url}/storage/v1/object/list/${BUCKET_IMAGES}`, {
      method: "POST",
      headers: entetes(config, { "Content-Type": "application/json" }),
      body: JSON.stringify({ prefix: prefixe, limit: 1000 }),
    });
    if (!reponse.ok) throw new Error(`Lecture du stockage impossible (HTTP ${reponse.status})`);
    for (const objet of await reponse.json()) {
      const chemin = `${prefixe}/${objet.name}`;
      if (objet.id) chemins.push(chemin);
      else aLire.push(chemin);
    }
  }
  if (!chemins.length) return 0;
  const reponse = await fetch(`${config.url}/storage/v1/object/${BUCKET_IMAGES}`, {
    method: "DELETE",
    headers: entetes(config, { "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: chemins }),
  });
  if (!reponse.ok) throw new Error(`Suppression d'images impossible (HTTP ${reponse.status})`);
  return chemins.length;
}

/** Dépose (ou remplace) une image PNG. */
export async function deposerPng(config, chemin, fichier) {
  const reponse = await fetch(`${config.url}/storage/v1/object/${BUCKET_IMAGES}/${chemin}`, {
    method: "POST",
    headers: entetes(config, {
      "Content-Type": "image/png",
      "x-upsert": "true",
      "Cache-Control": "3600",
    }),
    body: readFileSync(fichier),
  });
  if (!reponse.ok) throw new Error(`Dépôt de ${chemin} impossible (HTTP ${reponse.status})`);
}
