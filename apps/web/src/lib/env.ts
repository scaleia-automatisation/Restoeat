import { z } from "zod";

const schemaPublic = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url("NEXT_PUBLIC_SUPABASE_URL doit être une adresse web valide."),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .min(1, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY est manquante."),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
});

export type EnvPublic = z.infer<typeof schemaPublic>;

/**
 * Variables publiques (visibles par le navigateur). Les noms sont écrits en entier
 * pour que Next.js puisse les intégrer au code client.
 */
export function lireEnvPublic(): EnvPublic {
  const analyse = schemaPublic.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || undefined,
  });
  if (!analyse.success) {
    const details = analyse.error.issues.map((probleme) => `- ${probleme.message}`).join("\n");
    throw new Error(`Configuration incomplète (voir .env.example) :\n${details}`);
  }
  return analyse.data;
}

/** Vrai si la configuration Supabase publique est présente. */
export function supabaseConfigure(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
