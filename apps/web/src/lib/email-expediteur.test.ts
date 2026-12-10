import { describe, expect, it } from "vitest";
import { adresseExpediteur, verifierExpediteur } from "./email-expediteur";

describe("expéditeur des e-mails", () => {
  it("accepte une adresse eatresto.com, seule ou avec un nom", () => {
    expect(verifierExpediteur("Eatresto <bonjour@eatresto.com>")).toBeNull();
    expect(verifierExpediteur('"Eatresto <bonjour@eatresto.com>"')).toBeNull();
    expect(verifierExpediteur("bonjour@EatResto.com")).toBeNull();
  });

  it("refuse l'adresse de test de Resend", () => {
    expect(verifierExpediteur("Restoeat <onboarding@resend.dev>")).toMatch(/@eatresto\.com/);
  });

  it("refuse un autre domaine, un sous-domaine ou une valeur vide", () => {
    expect(verifierExpediteur("contact@gmail.com")).not.toBeNull();
    expect(verifierExpediteur("x@mail.eatresto.com")).not.toBeNull();
    expect(verifierExpediteur("x@eatresto.com.pirate.net")).not.toBeNull();
    expect(verifierExpediteur("")).toMatch(/absente/);
    expect(verifierExpediteur(undefined)).toMatch(/absente/);
    expect(verifierExpediteur("Eatresto")).toMatch(/pas une adresse/);
  });

  it("lit l'adresse entre chevrons", () => {
    expect(adresseExpediteur("Eatresto <Bonjour@eatresto.com>")).toBe("bonjour@eatresto.com");
  });
});
