import { describe, expect, it } from "vitest";
import {
  analyserMontant,
  estDevise,
  formaterMontantDeuxDecimales,
  formaterMontant,
  montantPourSaisie,
  sommeMontants,
} from "./argent";

const espace = /[\s\u00a0\u202f]/g;
const normaliser = (texte: string) => texte.replace(espace, " ");

describe("formaterMontant", () => {
  it("affiche les euros avec deux décimales", () => {
    expect(normaliser(formaterMontant(1250, "EUR"))).toBe("12,50 €");
    expect(normaliser(formaterMontant(4990, "EUR"))).toBe("49,90 €");
    expect(normaliser(formaterMontant(0, "EUR"))).toBe("0,00 €");
  });

  it("affiche le franc CFA sans décimales", () => {
    expect(normaliser(formaterMontant(5000, "XOF"))).toBe("5 000 FCFA");
    expect(normaliser(formaterMontant(1500, "XAF"))).toBe("1 500 FCFA");
    expect(normaliser(formaterMontant(4550, "MAD"))).toBe("45,50 DH");
  });

  it("affiche toujours deux décimales dans la personnalisation", () => {
    expect(normaliser(formaterMontantDeuxDecimales(5000, "XOF"))).toBe("5 000,00 FCFA");
    expect(normaliser(formaterMontantDeuxDecimales(1250, "EUR"))).toBe("12,50 €");
  });

  it("refuse un montant à virgule", () => {
    expect(() => formaterMontant(12.5, "EUR")).toThrow(RangeError);
  });
});

describe("analyserMontant", () => {
  it("accepte la virgule et le point", () => {
    expect(analyserMontant("12,5", "EUR")).toBe(1250);
    expect(analyserMontant("12.50", "EUR")).toBe(1250);
    expect(analyserMontant("0,05", "EUR")).toBe(5);
    expect(analyserMontant("8", "EUR")).toBe(800);
  });

  it("accepte les espaces de milliers", () => {
    expect(analyserMontant("5 000", "XOF")).toBe(5000);
    expect(analyserMontant("1 234,56", "EUR")).toBe(123456);
  });

  it("refuse les saisies invalides", () => {
    expect(analyserMontant("12,345", "EUR")).toBeNull();
    expect(analyserMontant("abc", "EUR")).toBeNull();
    expect(analyserMontant("", "EUR")).toBeNull();
    expect(analyserMontant("10,5", "XOF")).toBeNull();
    expect(analyserMontant("500,50", "XOF")).toBeNull();
  });

  it("accepte « ,00 » en franc CFA", () => {
    expect(analyserMontant("500,00", "XOF")).toBe(500);
    expect(analyserMontant("1 500,0", "XAF")).toBe(1500);
  });

  it("gère les montants négatifs (contre-passation)", () => {
    expect(analyserMontant("-2,00", "EUR")).toBe(-200);
  });
});

describe("sommeMontants", () => {
  it("additionne des entiers", () => {
    expect(sommeMontants([200, 200, 200, 200, 200])).toBe(1000);
  });

  it("refuse une valeur non entière", () => {
    expect(() => sommeMontants([100, 0.1])).toThrow(RangeError);
  });
});

describe("estDevise", () => {
  it("reconnaît les devises prises en charge", () => {
    expect(estDevise("EUR")).toBe(true);
    expect(estDevise("XOF")).toBe(true);
    expect(estDevise("USD")).toBe(false);
  });

  it("prépare un montant pour la saisie, relu à l'identique", () => {
    expect(montantPourSaisie(32732, "XOF")).toBe("32 732");
    expect(montantPourSaisie(4990, "EUR")).toBe("49,90");
    expect(analyserMontant(montantPourSaisie(123456, "EUR"), "EUR")).toBe(123456);
  });
});
