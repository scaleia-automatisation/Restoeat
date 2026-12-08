import "server-only";
import { headers } from "next/headers";

/** Adresse IP du visiteur, telle que transmise par l'hébergeur (Vercel). */
export async function adresseIp(): Promise<string | null> {
  const entetes = await headers();
  const transmise = entetes.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = transmise || entetes.get("x-real-ip") || null;
  // Garde uniquement une valeur qui ressemble à une adresse IP (v4 ou v6).
  return ip && /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : null;
}
