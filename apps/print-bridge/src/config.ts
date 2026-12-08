import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Configuration locale du Print Bridge. Le fichier contient la session du compte technique
 * (jamais la clé secrète du serveur) : il est lisible par l'utilisateur Windows seulement.
 */
export interface ConfigurationPont {
  serveur: string;
  supabaseUrl: string;
  clePublique: string;
  appareil: string;
  restaurant: string;
  refreshToken: string;
  accessToken?: string;
}

export function cheminConfiguration(): string {
  if (process.env.RESTOEAT_PONT_CONFIG) return process.env.RESTOEAT_PONT_CONFIG;
  const base = process.env.APPDATA ?? join(homedir(), ".config");
  return join(base, "Restoeat", "pont.json");
}

export async function lireConfiguration(
  chemin = cheminConfiguration(),
): Promise<ConfigurationPont | null> {
  try {
    const brut = JSON.parse(await readFile(chemin, "utf8")) as Partial<ConfigurationPont>;
    if (!brut.supabaseUrl || !brut.clePublique || !brut.refreshToken || !brut.appareil) return null;
    return brut as ConfigurationPont;
  } catch {
    return null;
  }
}

/** Écriture atomique : un fichier à moitié écrit ne doit jamais faire perdre la session. */
export async function ecrireConfiguration(
  configuration: ConfigurationPont,
  chemin = cheminConfiguration(),
): Promise<void> {
  await mkdir(dirname(chemin), { recursive: true });
  const temporaire = `${chemin}.tmp`;
  await writeFile(temporaire, JSON.stringify(configuration, null, 2), { mode: 0o600 });
  await rename(temporaire, chemin);
  await chmod(chemin, 0o600).catch(() => undefined);
}
