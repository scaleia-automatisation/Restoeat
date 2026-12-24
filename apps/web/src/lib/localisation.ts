/** Position de l'appareil (autorisation demandée par le navigateur), ou un message à afficher. */
export type ResultatLocalisation =
  { ok: true; latitude: number; longitude: number } | { ok: false; message: string };

export function localiser({ precise = false } = {}): Promise<ResultatLocalisation> {
  if (!("geolocation" in navigator)) {
    return Promise.resolve({
      ok: false,
      message: "La localisation n'est pas disponible sur cet appareil.",
    });
  }
  return new Promise((resoudre) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resoudre({ ok: true, latitude: coords.latitude, longitude: coords.longitude }),
      (erreur) =>
        resoudre({
          ok: false,
          message:
            erreur.code === erreur.PERMISSION_DENIED
              ? "Position refusée : autorisez la localisation dans votre navigateur."
              : "Position introuvable pour le moment. Réessayez.",
        }),
      { enableHighAccuracy: precise, timeout: 15_000, maximumAge: precise ? 0 : 300_000 },
    );
  });
}
