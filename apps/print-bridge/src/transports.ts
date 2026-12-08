import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export interface ImprimantePont {
  id: string;
  nom: string;
  usage: "ticket" | "etiquette";
  connexion: "reseau" | "usb" | "epos";
  adresse_ip: string | null;
  port: number;
  nom_systeme: string | null;
  largeur_mm: number;
  langage: "escpos" | "tspl" | "zpl";
  etiquette_largeur_mm?: number;
  etiquette_hauteur_mm?: number;
}

const DELAI_MS = 10_000;

/** Envoi brut sur le port 9100 (« RAW » / JetDirect), le plus courant pour les imprimantes réseau. */
export function envoyerTcp(
  adresse: string,
  port: number,
  octets: Uint8Array,
  delaiMs = DELAI_MS,
): Promise<void> {
  return new Promise((resoudre, rejeter) => {
    const socket = new Socket();
    let termine = false;
    const finir = (erreur?: Error) => {
      if (termine) return;
      termine = true;
      socket.destroy();
      if (erreur) rejeter(erreur);
      else resoudre();
    };
    socket.setTimeout(delaiMs, () =>
      finir(new Error(`Imprimante injoignable (${adresse}:${port})`)),
    );
    socket.once("error", (erreur: NodeJS.ErrnoException) =>
      finir(
        new Error(`Imprimante injoignable (${adresse}:${port}, ${erreur.code ?? erreur.message})`),
      ),
    );
    socket.connect(port, adresse, () => {
      socket.end(Buffer.from(octets), () => finir());
    });
  });
}

const executer = promisify(execFile);

/** USB sous Windows : l'imprimante est partagée, on copie les octets bruts vers le partage. */
export async function envoyerPartageWindows(nomPartage: string, octets: Uint8Array): Promise<void> {
  if (process.platform !== "win32") {
    throw new Error(
      "L'impression USB passe par un partage Windows : lancez le Print Bridge sous Windows",
    );
  }
  if (!/^[\w .-]{1,100}$/.test(nomPartage)) throw new Error("Nom de partage invalide");
  const fichier = join(tmpdir(), `restoeat-${randomUUID()}.bin`);
  await writeFile(fichier, octets);
  try {
    // Pas d'interpréteur de commandes : copy est appelé avec des arguments séparés.
    await executer("cmd.exe", ["/d", "/c", "copy", "/b", fichier, `\\\\localhost\\${nomPartage}`], {
      timeout: DELAI_MS,
      windowsHide: true,
    });
  } catch {
    throw new Error(`Imprimante USB « ${nomPartage} » indisponible`);
  } finally {
    await unlink(fichier).catch(() => undefined);
  }
}

/** Epson ePOS-Print : XML envoyé en HTTP à l'imprimante. */
export async function envoyerEpos(adresse: string, xml: string, delaiMs = DELAI_MS): Promise<void> {
  const reponse = await fetch(
    `http://${adresse}/cgi-bin/epos/service.cgi?devid=local_printer&timeout=${delaiMs}`,
    {
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""' },
      body: xml,
      signal: AbortSignal.timeout(delaiMs + 2_000),
    },
  ).catch(() => {
    throw new Error(`Imprimante ePOS injoignable (${adresse})`);
  });
  const texte = await reponse.text();
  if (!reponse.ok || !/success="true"/.test(texte)) {
    const code = /code="([^"]*)"/.exec(texte)?.[1];
    throw new Error(`Imprimante ePOS en erreur${code ? ` (${code})` : ""}`);
  }
}
