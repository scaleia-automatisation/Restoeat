import { expect, test } from "@playwright/test";

test.describe("choix d'une couleur", () => {
  test.skip(process.env.RESTOEAT_VITRINE_DESIGN !== "1", "Vitrine désactivée");

  test("toucher le cercle ou saisir le code choisit la même couleur", async ({ page }) => {
    await page.goto("/systeme-design");
    const cercle = page.getByRole("slider", { name: "Couleur : cercle des teintes" });
    const code = page.getByRole("textbox", { name: "Couleur" });
    const envoyee = page.locator('input[type="hidden"][name="couleur"]');
    const apercu = page.locator("[data-apercu-couleur]");
    await expect(code).toHaveValue("#dc2626");

    // 1. Un point du cercle : le code s'affiche et la couleur est choisie.
    await cercle.scrollIntoViewIfNeeded();
    const { width, height } = (await cercle.boundingBox())!;
    await cercle.click({ position: { x: width / 2, y: height - 8 } });
    await expect(code).not.toHaveValue("#dc2626");
    const choisie = await code.inputValue();
    expect(choisie).toMatch(/^#[0-9a-f]{6}$/);
    await expect(envoyee).toHaveValue(choisie);
    await expect(cercle).toHaveAttribute("aria-valuetext", choisie);
    // Le bas du cercle est cyan.
    expect(Math.abs(Number(await cercle.getAttribute("aria-valuenow")) - 180)).toBeLessThan(5);

    // 2. Un code saisi, même sans dièse : l'aperçu et le cercle suivent.
    await code.fill("2563EB");
    await expect(envoyee).toHaveValue("#2563eb");
    await expect(apercu).toHaveCSS("background-color", "rgb(37, 99, 235)");
    await expect(cercle).toHaveAttribute("aria-valuenow", "221");
    await code.blur();
    await expect(code).toHaveValue("#2563eb");

    // 3. Au clavier.
    await cercle.press("ArrowRight");
    await expect(cercle).toHaveAttribute("aria-valuenow", "226");
    await expect(code).not.toHaveValue("#2563eb");
  });
});
