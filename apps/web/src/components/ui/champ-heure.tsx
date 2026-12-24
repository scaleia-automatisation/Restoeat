"use client";

import { useId, useState } from "react";
import { completerHeure } from "@restoeat/shared";
import { Champ, type ChampProps } from "./champ";

/**
 * Heure toujours sur 24 h. Le champ « heure » du navigateur affiche AM/PM selon la langue de
 * l'appareil : ici on tape « 9 », « 930 » ou « 14h », et le champ se complète en « 09:00 »…
 */
export function ChampHeure(props: Omit<ChampProps, "type" | "onBlur">) {
  return (
    <Champ
      inputMode="numeric"
      autoComplete="off"
      placeholder="12:00"
      maxLength={5}
      {...props}
      onBlur={({ target }) => {
        const complete = completerHeure(target.value);
        if (complete === target.value) return;
        // Passe par le navigateur pour qu'un champ contrôlé par React reçoive aussi la valeur.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          target,
          complete,
        );
        target.dispatchEvent(new Event("input", { bubbles: true }));
      }}
    />
  );
}

/** Date et heure sur 24 h ; la valeur est « AAAA-MM-JJTHH:MM », ou vide sans date. */
export function ChampDateHeure({
  libelle,
  name,
  valeurInitiale = "",
  aide,
  erreur,
  onChanger,
}: {
  libelle: string;
  name?: string;
  valeurInitiale?: string;
  aide?: string;
  erreur?: string;
  onChanger?: (valeur: string) => void;
}) {
  const [date, setDate] = useState(valeurInitiale.slice(0, 10));
  const [heure, setHeure] = useState(valeurInitiale.slice(11, 16) || "12:00");
  const idTexte = useId();
  const valeur = (d: string, h: string) => (d ? `${d}T${completerHeure(h)}` : "");
  return (
    <fieldset
      aria-describedby={erreur || aide ? idTexte : undefined}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <legend className="mb-1.5 text-sm font-medium text-texte">{libelle}</legend>
      <div className="grid grid-cols-[1fr_6.5rem] gap-2">
        <Champ
          libelle="Date"
          type="date"
          className="w-full"
          value={date}
          aria-invalid={erreur ? true : undefined}
          onChange={({ target }) => {
            setDate(target.value);
            onChanger?.(valeur(target.value, heure));
          }}
        />
        <ChampHeure
          libelle="Heure"
          className="w-full"
          value={heure}
          aria-invalid={erreur ? true : undefined}
          onChange={({ target }) => {
            setHeure(target.value);
            onChanger?.(valeur(date, target.value));
          }}
        />
      </div>
      {name ? <input type="hidden" name={name} value={valeur(date, heure)} /> : null}
      {erreur || aide ? (
        <p id={idTexte} className={erreur ? "text-sm text-danger" : "text-sm text-texte-doux"}>
          {erreur ?? aide}
        </p>
      ) : null}
    </fieldset>
  );
}
