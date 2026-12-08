"use client";

import { useState } from "react";
import { Bouton, Modale } from "@/components/ui";

export function DemoModale() {
  const [ouverte, setOuverte] = useState(false);
  return (
    <>
      <Bouton variante="secondaire" onClick={() => setOuverte(true)}>
        Ouvrir la confirmation
      </Bouton>
      <Modale
        ouverte={ouverte}
        titre="Confirmer que ce produit est prêt ?"
        onFermer={() => setOuverte(false)}
        actions={
          <>
            <Bouton variante="secondaire" onClick={() => setOuverte(false)}>
              Annuler
            </Bouton>
            <Bouton onClick={() => setOuverte(false)}>Confirmer</Bouton>
          </>
        }
      >
        <p className="text-texte-doux">
          Exemple de fenêtre utilisée pour la validation en cuisine.
        </p>
      </Modale>
    </>
  );
}
