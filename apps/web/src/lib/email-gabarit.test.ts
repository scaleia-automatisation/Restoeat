import { describe, expect, it } from "vitest";
import { ACCROCHE, rendreEmail } from "./email-gabarit";

const options = {
  siteUrl: "https://eatresto.com/",
  contact: { email: "bonjour@eatresto.com", telephone: "+221 77 000 00 00" },
};

describe("rendreEmail", () => {
  const { html, texte } = rendreEmail(
    {
      titre: "Votre connexion à eatresto.com",
      avant: ["Bonjour <Awa>,"],
      code: "314706",
      apres: ["Valable 10 minutes."],
    },
    options,
  );

  it("place le logo Eatresto centré en haut, depuis le site", () => {
    expect(html).toContain('src="https://eatresto.com/marque/logo-eatresto-email.png"');
    expect(html).toContain('alt="Eatresto"');
  });

  it("met le code en valeur dans le HTML et en clair dans le texte", () => {
    expect(html).toContain(">314706<");
    expect(texte).toMatch(/\b314706\b/);
  });

  it("ajoute l'accroche (sérénité, confiance) et le pied de page de contact", () => {
    expect(ACCROCHE).toMatch(/sérénité/);
    expect(ACCROCHE).toMatch(/confiance/);
    for (const attendu of ["bonjour@eatresto.com", "+221 77 000 00 00", "Dakar, Sénégal"]) {
      expect(html).toContain(attendu);
      expect(texte).toContain(attendu);
    }
    expect(html).toContain('href="tel:+221770000000"');
  });

  it("parle d'Eatresto et d'eatresto.com, jamais de Restoeat", () => {
    expect(html).toContain("eatresto.com");
    expect(html.toLowerCase()).not.toContain("restoeat");
    expect(texte.toLowerCase()).not.toContain("restoeat");
  });

  it("échappe le contenu", () => {
    expect(html).toContain("Bonjour &lt;Awa&gt;,");
    expect(html).not.toContain("<Awa>");
  });

  it("omet le téléphone quand il n'est pas renseigné", () => {
    const sansTel = rendreEmail(
      { titre: "T", avant: [] },
      { ...options, contact: { email: "bonjour@eatresto.com", telephone: null } },
    );
    expect(sansTel.html).not.toContain("tel:");
  });
});
