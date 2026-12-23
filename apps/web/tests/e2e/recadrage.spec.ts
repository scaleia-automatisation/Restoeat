import { expect, test, type Page } from "@playwright/test";

/** Image d'essai : moitié gauche rouge, moitié droite bleue. */
async function imageEssai(page: Page, largeur: number, hauteur: number, type: string) {
  const base64 = await page.evaluate(
    ([l, h, t]) => {
      const toile = document.createElement("canvas");
      toile.width = l;
      toile.height = h;
      const contexte = toile.getContext("2d")!;
      contexte.fillStyle = "#ff0000";
      contexte.fillRect(0, 0, l / 2, h);
      contexte.fillStyle = "#0000ff";
      contexte.fillRect(l / 2, 0, l / 2, h);
      return toile.toDataURL(t).split(",")[1]!;
    },
    [largeur, hauteur, type] as const,
  );
  return { name: "essai.img", mimeType: type, buffer: Buffer.from(base64, "base64") };
}

/** Couleurs de l'aperçu aux quarts gauche et droit. */
function couleursApercu(page: Page, nom: string) {
  return page.getByRole("img", { name: nom }).evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const toile = document.createElement("canvas");
    toile.width = img.naturalWidth;
    toile.height = img.naturalHeight;
    const contexte = toile.getContext("2d")!;
    contexte.drawImage(img, 0, 0);
    return [0.25, 0.75].map((x) => {
      const [r, , b] = contexte.getImageData(toile.width * x, toile.height / 2, 1, 1).data;
      return r! > b! ? "rouge" : "bleu";
    });
  });
}

test.describe("recadrage du logo et de la couverture", () => {
  test.skip(process.env.RESTOEAT_VITRINE_DESIGN !== "1", "Vitrine désactivée");

  test.beforeEach(async ({ page }) => {
    await page.goto("/systeme-design/recadrage");
  });

  test("à l'insertion, après une erreur, puis après l'enregistrement", async ({ page }) => {
    const formulaire = page.getByRole("form", { name: "Vitrine" });
    const fenetre = page.getByRole("dialog", { name: "Recadrer la photo de couverture" });
    const cadre = page.getByTestId("cadre-recadrage");
    const recus = page.getByRole("list", { name: "Images reçues" });
    const apercu = "Aperçu : Recadrer la photo de couverture";

    // 1. La fenêtre s'ouvre dès le choix du fichier ; on zoome puis on glisse vers la droite.
    const champ = formulaire.getByLabel("Remplacer la photo de couverture");
    await champ.setInputFiles(await imageEssai(page, 2400, 1600, "image/jpeg"));
    await expect(fenetre).toBeVisible();
    const boite = (await cadre.boundingBox())!;
    expect(boite.width / boite.height).toBeCloseTo(2, 1);
    await fenetre.getByRole("slider", { name: "Zoom" }).fill("2");
    const y = boite.y + boite.height / 2;
    await page.mouse.move(boite.x + 10, y);
    await page.mouse.down();
    await page.mouse.move(boite.x + boite.width - 10, y, { steps: 5 });
    await page.mouse.up();
    await fenetre.getByRole("button", { name: "Valider le cadrage" }).click();
    await expect(fenetre).toBeHidden();
    await expect(formulaire.getByText("Prête : enregistrez la vitrine")).toBeVisible();
    expect(await couleursApercu(page, apercu)).toEqual(["rouge", "rouge"]);

    // 2. Un refus du serveur ne perd pas l'image recadrée.
    await formulaire.getByLabel("Présentation du restaurant").fill("erreur");
    await formulaire.getByRole("button", { name: "Enregistrer la vitrine" }).click();
    await expect(formulaire.getByText("Présentation refusée.")).toBeVisible();
    await formulaire.getByLabel("Présentation du restaurant").fill("");
    await formulaire.getByRole("button", { name: "Enregistrer la vitrine" }).click();
    await expect(formulaire.getByText("Vitrine enregistrée.")).toBeVisible();
    await expect(recus).toContainText("couverture image/jpeg 1200x600");
    await expect(formulaire.getByText("Prête : enregistrez la vitrine")).toBeHidden();

    // 3. Après l'enregistrement, on retrouve la photo d'origine et on change le cadrage.
    await formulaire.getByRole("button", { name: "Recadrer la photo de couverture" }).click();
    await expect(fenetre).toBeVisible();
    await cadre.focus();
    for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowRight");
    await fenetre.getByRole("button", { name: "Valider le cadrage" }).click();
    await expect(fenetre).toBeHidden();
    expect(await couleursApercu(page, apercu)).toEqual(["bleu", "bleu"]);

    // 4. Annuler revient à l'image enregistrée.
    await formulaire.getByRole("button", { name: "Annuler" }).click();
    expect(await couleursApercu(page, apercu)).toEqual(["rouge", "rouge"]);
  });

  test("une image déjà enregistrée se recadre", async ({ page }) => {
    const formulaire = page.getByRole("form", { name: "Vitrine" });
    await formulaire.getByRole("button", { name: "Recadrer la photo de couverture" }).click();
    const fenetre = page.getByRole("dialog", { name: "Recadrer la photo de couverture" });
    await fenetre.getByRole("button", { name: "Zoomer", exact: true }).click();
    await fenetre.getByRole("button", { name: "Valider le cadrage" }).click();
    await formulaire.getByRole("button", { name: "Enregistrer la vitrine" }).click();
    await expect(page.getByRole("list", { name: "Images reçues" })).toContainText(
      "couverture image/jpeg",
    );
  });

  test("un logo large reste entier dans un carré, un fichier illisible est refusé", async ({
    page,
  }) => {
    const formulaire = page.getByRole("form", { name: "Vitrine" });
    const champ = formulaire.getByLabel("Logo", { exact: true });
    const fenetre = page.getByRole("dialog", { name: "Recadrer le logo" });

    await champ.setInputFiles({
      name: "faux.png",
      mimeType: "image/png",
      buffer: Buffer.from("pas une image"),
    });
    await expect(formulaire.getByText("Cette image est illisible.")).toBeVisible();
    await expect(fenetre).toBeHidden();

    // Annuler la fenêtre n'envoie rien.
    const logo = await imageEssai(page, 600, 200, "image/png");
    await champ.setInputFiles(logo);
    await fenetre.getByRole("button", { name: "Annuler" }).click();
    await expect(fenetre).toBeHidden();
    await expect(champ).toHaveValue("");

    await champ.setInputFiles(logo);
    await fenetre.getByRole("button", { name: "Valider le cadrage" }).click();
    expect(await couleursApercu(page, "Aperçu : Recadrer le logo")).toEqual(["rouge", "bleu"]);
    await formulaire.getByRole("button", { name: "Enregistrer la vitrine" }).click();
    await expect(page.getByRole("list", { name: "Images reçues" })).toContainText(
      "logo image/png 600x600",
    );
  });
});
