import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { adresseRestoeat, envoyerEmail, expediteur } = await import("./email");

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("EMAIL_FROM", "");
  vi.stubEnv("EMAIL_FROM_NAME", "");
  vi.stubEnv("EMAIL_DOMAINE", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

function corpsEnvoye(): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return JSON.parse(init.body as string) as Record<string, unknown>;
}

describe("adresses Restoeat", () => {
  it("utilise le domaine par défaut puis EMAIL_DOMAINE", () => {
    expect(adresseRestoeat("bonjour")).toBe("bonjour@eatresto.com");
    vi.stubEnv("EMAIL_DOMAINE", "exemple.sn");
    expect(adresseRestoeat("recrutement")).toBe("recrutement@exemple.sn");
    vi.stubEnv("EMAIL_FROM_NAME", "Équipe Restoeat");
    expect(expediteur("commande")).toBe("Équipe Restoeat <commande@exemple.sn>");
  });
});

describe("envoyerEmail", () => {
  it("refuse l'envoi sans clé Resend", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const r = await envoyerEmail({ a: "x@y.sn", sujet: "s", texte: "t" });
    expect(r.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("envoie depuis bonjour@ par défaut, sans adresse de réponse", async () => {
    await envoyerEmail({ a: "x@y.sn", sujet: "s", texte: "t" });
    const corps = corpsEnvoye();
    expect(corps.from).toBe("Restoeat <bonjour@eatresto.com>");
    expect(corps.to).toEqual(["x@y.sn"]);
    expect(corps).not.toHaveProperty("reply_to");
  });

  it("respecte EMAIL_FROM, sauf si une boîte est demandée", async () => {
    vi.stubEnv("EMAIL_FROM", "Resto <bonjour@autre.sn>");
    await envoyerEmail({ a: "x@y.sn", sujet: "s", texte: "t" });
    expect(corpsEnvoye().from).toBe("Resto <bonjour@autre.sn>");
    fetchMock.mockClear();
    await envoyerEmail({
      a: "x@y.sn",
      sujet: "s",
      texte: "t",
      de: "commande",
      repondreA: "a@b.sn",
    });
    expect(corpsEnvoye()).toMatchObject({
      from: "Restoeat <commande@eatresto.com>",
      reply_to: ["a@b.sn"],
    });
  });

  it("signale un refus de Resend", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 422 }));
    const r = await envoyerEmail({ a: "x@y.sn", sujet: "s", texte: "t" });
    expect(r.ok).toBe(false);
  });
});
