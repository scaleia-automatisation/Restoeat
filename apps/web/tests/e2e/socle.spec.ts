import { expect, test } from "@playwright/test";

test("la page d'accueil s'affiche en français", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Restoeat" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
});

test("les en-têtes de sécurité sont envoyés", async ({ request }) => {
  const reponse = await request.get("/");
  expect(reponse.headers()["x-frame-options"]).toBe("DENY");
  expect(reponse.headers()["x-content-type-options"]).toBe("nosniff");
  expect(reponse.headers()["x-powered-by"]).toBeUndefined();
});

test("une page inconnue affiche une erreur 404 en français", async ({ page }) => {
  const reponse = await page.goto("/page-qui-n-existe-pas");
  expect(reponse?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
});

test.describe("système de design", () => {
  test.skip(process.env.RESTOEAT_VITRINE_DESIGN !== "1", "Vitrine désactivée");

  test("le thème sombre est appliqué et conservé", async ({ page }) => {
    await page.goto("/systeme-design");
    await page.getByRole("radio", { name: "Sombre" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "sombre");
    await expect
      .poll(
        async () =>
          (await page.context().cookies()).find((c) => c.name === "restoeat-theme")?.value,
      )
      .toBe("sombre");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "sombre");
  });

  test("la fenêtre de confirmation s'ouvre et se ferme", async ({ page }) => {
    await page.goto("/systeme-design");
    await page.getByRole("button", { name: "Ouvrir la confirmation" }).click();
    const fenetre = page.getByRole("dialog", { name: "Confirmer que ce produit est prêt ?" });
    await expect(fenetre).toBeVisible();
    await fenetre.getByRole("button", { name: "Annuler" }).click();
    await expect(fenetre).toBeHidden();
  });
});
