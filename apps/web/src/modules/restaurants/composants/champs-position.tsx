"use client";

import { useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { Bouton, Champ } from "@/components/ui";
import { localiser } from "@/lib/localisation";

interface ChampPosition {
  name: string;
  defaultValue?: string;
  erreur?: string;
}

/** Position exacte du restaurant (facultative) : remplie par l'appareil ou saisie à la main. */
export function ChampsPosition({
  latitude,
  longitude,
}: {
  latitude: ChampPosition;
  longitude: ChampPosition;
}) {
  const champLatitude = useRef<HTMLInputElement>(null);
  const champLongitude = useRef<HTMLInputElement>(null);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);

  function remplir(lat: string, lng: string) {
    if (champLatitude.current) champLatitude.current.value = lat;
    if (champLongitude.current) champLongitude.current.value = lng;
  }

  async function utiliserMaPosition() {
    setEnCours(true);
    setMessage(null);
    const resultat = await localiser({ precise: true });
    setEnCours(false);
    if (!resultat.ok) {
      setMessage({ texte: resultat.message, erreur: true });
      return;
    }
    remplir(resultat.latitude.toFixed(6), resultat.longitude.toFixed(6));
    setMessage({ texte: "Position trouvée. Enregistrez pour la garder.", erreur: false });
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-bordure p-4">
      <legend className="px-1 text-sm font-medium">Position exacte (facultatif)</legend>
      <p className="text-sm text-texte-doux">
        Pour apparaître à la bonne distance chez les clients proches. Sans elle, c&apos;est le
        centre de votre ville qui compte. Elle sert aussi au rayon de livraison. Le plus simple :
        touchez le bouton depuis le restaurant.
      </p>
      <div className="flex flex-wrap gap-2">
        <Bouton variante="secondaire" onClick={utiliserMaPosition} enCours={enCours}>
          <LocateFixed className="size-4" aria-hidden />
          Je suis au restaurant
        </Bouton>
        <Bouton
          variante="fantome"
          onClick={() => {
            remplir("", "");
            setMessage({ texte: "Position effacée. Enregistrez pour confirmer.", erreur: false });
          }}
        >
          Effacer la position
        </Bouton>
      </div>
      <p
        role="status"
        className={message?.erreur ? "text-sm text-danger" : "text-sm text-texte-doux"}
      >
        {message?.texte}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ ref={champLatitude} libelle="Latitude" placeholder="14,6928" {...latitude} />
        <Champ ref={champLongitude} libelle="Longitude" placeholder="-17,4467" {...longitude} />
      </div>
    </fieldset>
  );
}
