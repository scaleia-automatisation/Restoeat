// Descriptions envoyées au générateur d'images (generer-photos.mjs), une par visuel.

/** Description en anglais (meilleurs résultats) : le texte ne doit jamais apparaître dans l'image. */
export function invite(restaurant, visuel) {
  const lieu = `${restaurant.ville} (${restaurant.pays})`;
  if (visuel.type === "profil") {
    return `Minimal flat vector logo emblem for a restaurant called "${restaurant.nom}" in ${lieu}, cuisine: ${restaurant.cuisines.join(", ")}. Simple bold icon centered on a solid ${restaurant.couleur} background, accent color ${restaurant.couleurClaire}, no text, no letters, no words, square app icon style.`;
  }
  if (visuel.type === "banniere") {
    return `Wide warm photograph of the dining room and terrace of "${restaurant.nom}", a ${restaurant.cuisines.join(" and ")} restaurant in ${lieu}, West/Central Africa. ${restaurant.description.replace(/Restaurant de démonstration Restoeat\.?/, "")} Inviting atmosphere, natural light, appetizing dishes on tables, colors echoing ${restaurant.couleur}. No text, no signs with writing, no logos, no people facing the camera.`;
  }
  return `Professional food photography of "${visuel.nom}" (${visuel.description}), as served in a ${restaurant.cuisines.join(" / ")} restaurant in ${lieu}. Single generous portion, appetizing, realistic, three-quarter top view, soft natural light, simple table, shallow depth of field. No text, no watermark, no hands.`;
}
