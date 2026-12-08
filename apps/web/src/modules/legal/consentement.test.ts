import { describe, expect, it } from "vitest";
import { ecrireConsentement, lireConsentement } from "./consentement";

describe("consentement", () => {
  it("lit le choix parmi les autres cookies", () => {
    expect(lireConsentement("a=1; restoeat_consentement=erreurs; b=2")).toBe("erreurs");
    expect(lireConsentement("restoeat_consentement=refus")).toBe("refus");
  });
  it("ignore une valeur absente ou inconnue", () => {
    expect(lireConsentement("")).toBeNull();
    expect(lireConsentement("restoeat_consentement=oui")).toBeNull();
  });
  it("écrit un cookie de six mois", () => {
    expect(ecrireConsentement("refus")).toMatch(
      /^restoeat_consentement=refus; Path=\/; Max-Age=\d+/,
    );
  });
});
