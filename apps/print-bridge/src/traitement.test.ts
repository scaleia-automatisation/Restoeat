import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ecrireConfiguration, lireConfiguration } from "./config";
import { imprimer, traiterFile, type Base, type Transports } from "./traitement";
import { envoyerTcp, type ImprimantePont } from "./transports";

const imprimante: ImprimantePont = {
  id: "i1",
  nom: "Caisse",
  usage: "ticket",
  connexion: "reseau",
  adresse_ip: "127.0.0.1",
  port: 9100,
  nom_systeme: null,
  largeur_mm: 80,
  langage: "escpos",
};

const travail = (id: string) => ({
  id,
  imprimante_id: "i1",
  document: "test",
  contenu: { document: "test" as const, restaurant: "Chez Awa", imprimante: "Caisse" },
  duplicata: false,
});

function faussesTransports(): Transports & { tcp: ReturnType<typeof vi.fn> } {
  return {
    tcp: vi.fn(async () => undefined),
    usb: vi.fn(async () => undefined),
    epos: vi.fn(async () => undefined),
  };
}

describe("traitement de la file", () => {
  it("réserve, imprime puis confirme chaque travail", async () => {
    const terminer = vi.fn(async () => undefined);
    const base: Base = {
      travaux: async () => ({
        imprimantes: [imprimante],
        travaux: [
          { id: "t1", imprimante_id: "i1" },
          { id: "t2", imprimante_id: "i1" },
        ],
      }),
      reserver: async (id) => (id === "t2" ? null : travail(id)),
      terminer,
    };
    const transports = faussesTransports();
    expect(await traiterFile(base, undefined, transports)).toBe(1);
    expect(transports.tcp).toHaveBeenCalledTimes(1);
    expect(terminer).toHaveBeenCalledWith("t1", true);
  });

  it("signale l'erreur et laisse les autres travaux de l'imprimante en attente", async () => {
    const terminer = vi.fn(async () => undefined);
    const reserver = vi.fn(async (id: string) => travail(id));
    const base: Base = {
      travaux: async () => ({
        imprimantes: [imprimante],
        travaux: [
          { id: "t1", imprimante_id: "i1" },
          { id: "t2", imprimante_id: "i1" },
        ],
      }),
      reserver,
      terminer,
    };
    const transports = faussesTransports();
    transports.tcp.mockRejectedValueOnce(new Error("Imprimante injoignable (127.0.0.1:9100)"));
    expect(await traiterFile(base, undefined, transports)).toBe(0);
    expect(terminer).toHaveBeenCalledWith("t1", false, "Imprimante injoignable (127.0.0.1:9100)");
    expect(reserver).toHaveBeenCalledTimes(1);
  });

  it("choisit le bon transport", async () => {
    const transports = faussesTransports();
    await imprimer(travail("t1"), { ...imprimante, connexion: "epos" }, transports);
    expect(transports.epos).toHaveBeenCalledWith(
      "127.0.0.1",
      expect.stringContaining("<epos-print"),
    );
    await imprimer(
      travail("t1"),
      { ...imprimante, connexion: "usb", nom_systeme: "EPSON" },
      transports,
    );
    expect(transports.usb).toHaveBeenCalledWith("EPSON", expect.any(Uint8Array));
    await imprimer(
      travail("t1"),
      { ...imprimante, usage: "etiquette", langage: "zpl" },
      transports,
    );
    const zpl = Buffer.from(transports.tcp.mock.calls.at(-1)![2] as Uint8Array).toString("utf8");
    expect(zpl).toContain("^XA");
    await expect(
      imprimer(
        {
          ...travail("t2"),
          contenu: { document: "ticket_preparation", restaurant: "", numero: 1, lignes: [] },
        },
        { ...imprimante, langage: "tspl" },
        transports,
      ),
    ).rejects.toThrow(/étiquettes/);
  });
});

describe("envoi réseau (port 9100)", () => {
  it("envoie les octets ESC/POS à l'imprimante", async () => {
    const recus: Buffer[] = [];
    const serveur = createServer((socket) => socket.on("data", (d: Buffer) => recus.push(d)));
    await new Promise<void>((r) => serveur.listen(0, "127.0.0.1", r));
    const port = (serveur.address() as { port: number }).port;
    await imprimer(travail("t1"), { ...imprimante, port });
    await new Promise((r) => setTimeout(r, 50));
    serveur.close();
    const octets = Buffer.concat(recus);
    expect([...octets.subarray(0, 2)]).toEqual([0x1b, 0x40]);
    expect(octets.toString("latin1")).toContain("Impression de test");
  });

  it("échoue proprement quand l'imprimante ne répond pas", async () => {
    const serveur = createServer();
    await new Promise<void>((r) => serveur.listen(0, "127.0.0.1", r));
    const port = (serveur.address() as { port: number }).port;
    serveur.close();
    await expect(envoyerTcp("127.0.0.1", port, new Uint8Array([1]), 1000)).rejects.toThrow(
      /injoignable/,
    );
  });
});

describe("configuration", () => {
  it("s'enregistre et se relit", async () => {
    const chemin = join(await mkdtemp(join(tmpdir(), "pont-")), "pont.json");
    expect(await lireConfiguration(chemin)).toBeNull();
    const configuration = {
      serveur: "https://exemple.test",
      supabaseUrl: "https://projet.supabase.co",
      clePublique: "cle-publique",
      appareil: "a1",
      restaurant: "r1",
      refreshToken: "jeton",
    };
    await ecrireConfiguration(configuration, chemin);
    expect(await lireConfiguration(chemin)).toEqual(configuration);
  });
});
