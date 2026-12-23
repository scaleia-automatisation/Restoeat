"use client";

import { completerMontant, type Devise } from "@restoeat/shared";
import { Champ, type ChampProps } from "./champ";

/** Champ de prix : en quittant le champ, les centimes de la devise se complètent (« 1 » : « 1,00 »). */
export function ChampMontant({
  devise,
  ...props
}: Omit<ChampProps, "onBlur"> & { devise: Devise }) {
  return (
    <Champ
      inputMode="decimal"
      {...props}
      onBlur={({ target }) => {
        target.value = completerMontant(target.value, devise);
      }}
    />
  );
}
