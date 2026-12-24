import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  creerClientAdmin: () => {
    throw new Error("pas de base dans ce test");
  },
}));
vi.mock("@/lib/env", () => ({
  lireEnvPublic: () => ({ NEXT_PUBLIC_APP_URL: "https://eatresto.com" }),
}));

const { adresseEatresto, envoyerEmail } = await import("./email");

const fetchMock = vi.fn();
const MESSAGE = { a: "x@y.sn", sujet: "s", contenu: { titre: "Titre", avant: ["Bonjour"] } };

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("EMAIL_FROM", "Resto <bonjour@eatresto.com>");
  vi.stubEnv("MAILPIT_URL", "");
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

describe("envoyerEmail", () => {
  it("donne les adresses des boîtes sur eatresto.com", () => {
    expect(adresseEatresto("recrutement")).toBe("recrutement@eatresto.com");
  });

  it("refuse l'envoi sans clé Resend", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await envoyerEmail(MESSAGE)).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("envoie depuis EMAIL_FROM, sans adresse de réponse par défaut", async () => {
    expect((await envoyerEmail(MESSAGE)).ok).toBe(true);
    expect(corpsEnvoye()).toMatchObject({
      from: "Eatresto <bonjour@eatresto.com>",
      to: ["x@y.sn"],
    });
    expect(corpsEnvoye()).not.toHaveProperty("reply_to");
  });

  it("transmet l'adresse de réponse sans changer l'expéditeur", async () => {
    await envoyerEmail({ ...MESSAGE, repondreA: "a@b.sn" });
    expect(corpsEnvoye()).toMatchObject({
      from: "Eatresto <bonjour@eatresto.com>",
      reply_to: ["a@b.sn"],
    });
  });

  it("signale un refus de Resend", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(new Response("{}", { status: 422 }));
    expect((await envoyerEmail(MESSAGE)).ok).toBe(false);
  });
});
