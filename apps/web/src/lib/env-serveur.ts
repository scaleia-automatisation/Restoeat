import "server-only";
import { z } from "zod";

const schemaServeur = z.object({
  SUPABASE_SECRET_KEY: z.string().min(1, "SUPABASE_SECRET_KEY est manquante."),
});

/** Variables secrètes : utilisables uniquement côté serveur. */
export function lireEnvServeur(): z.infer<typeof schemaServeur> {
  const analyse = schemaServeur.safeParse({ SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY });
  if (!analyse.success) {
    throw new Error("Configuration serveur incomplète : SUPABASE_SECRET_KEY est manquante.");
  }
  return analyse.data;
}
