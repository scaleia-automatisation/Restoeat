"use server";

import { cookies } from "next/headers";
import { COOKIE_THEME, lireTheme } from "@/lib/theme";

export async function enregistrerTheme(valeur: string): Promise<void> {
  const theme = lireTheme(valeur);
  const magasin = await cookies();
  magasin.set(COOKIE_THEME, theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: false,
  });
}
