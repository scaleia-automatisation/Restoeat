import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  creerCompteConfirme,
  creerRestaurantPour,
  emailUnique,
  lienRecu,
  MOT_DE_PASSE,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("équipe", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("invitations, compte par identifiant, code PIN, rôle personnalisé et retrait", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("patronne", "Aminata");
    const { slug } = await creerRestaurantPour(proprietaire, "Maquis Équipe");
    const bruno = await creerCompteConfirme("serveur", "Bruno");
    const nouvelle = emailUnique("caissiere");
    const identifiant = `fatou-${randomUUID().slice(0, 6)}`;

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${slug}`));
    await page.goto(`/app/${slug}/equipe`);
    await expect(page.getByRole("heading", { name: "Équipe", level: 1 })).toBeVisible();

    // 1. Invitation d'une personne qui a déjà un compte : le lien s'affiche pour être transmis.
    const invitation = page.getByRole("form", { name: "Inviter une personne" });
    await invitation.getByLabel("Adresse e-mail").fill(bruno);
    await invitation.getByLabel("Rôle").selectOption({ label: "Serveur" });
    await invitation.getByRole("button", { name: "Inviter" }).click();
    await expect(page.getByText("Cette personne a déjà un compte")).toBeVisible();
    const lienBruno = new URL((await page.getByTestId("lien-invitation").textContent())!);

    // 2. Invitation d'une nouvelle adresse : un e-mail est envoyé.
    await invitation.getByLabel("Adresse e-mail").fill(nouvelle);
    await invitation.getByLabel("Rôle").selectOption({ label: "Caissier" });
    await invitation.getByRole("button", { name: "Inviter" }).click();
    await expect(page.getByText("Invitation envoyée par e-mail.")).toBeVisible();

    // 3. Compte sans e-mail : connexion par identifiant.
    const compte = page.getByRole("form", { name: "Créer un compte sans e-mail" });
    await compte.getByLabel("Prénom").fill("Fatou");
    await compte.getByLabel("Identifiant de connexion").fill(identifiant);
    await compte.getByLabel("Mot de passe", { exact: true }).fill(MOT_DE_PASSE);
    await compte.getByLabel("Rôle").selectOption({ label: "Cuisinier" });
    await compte.getByRole("button", { name: "Créer le compte" }).click();
    await expect(page.getByText(`l'identifiant « ${identifiant} »`)).toBeVisible();

    // 4. Rôle personnalisé (Premium pendant l'essai).
    const nouveauRole = page.getByRole("form", { name: "Nouveau rôle" });
    await nouveauRole.getByLabel("Nom du rôle").fill("Plongeur");
    await nouveauRole.getByLabel("Mettre en rupture").check();
    await nouveauRole.getByRole("button", { name: "Créer le rôle" }).click();
    await expect(page.getByRole("form", { name: "Rôle Plongeur" })).toBeVisible();

    // Tout cocher puis décocher deux permissions d'un coup sur un rôle existant.
    const rolePlongeur = page.getByRole("form", { name: "Rôle Plongeur" });
    await expect(rolePlongeur.getByRole("checkbox", { checked: true })).toHaveCount(1);
    await expect(nouveauRole.getByRole("checkbox", { checked: true })).toHaveCount(0);
    await rolePlongeur.getByRole("button", { name: "Tout cocher" }).click();
    await rolePlongeur.getByLabel("Gérer l'abonnement").uncheck();
    await rolePlongeur.getByLabel("Clôturer la caisse").uncheck();
    await rolePlongeur.getByRole("button", { name: "Enregistrer le rôle" }).click();
    // La confirmation est visible sans défiler, et le bouton ne tourne plus.
    await expect(rolePlongeur.getByText("Rôle enregistré avec 16 permissions.")).toBeInViewport();
    await expect(rolePlongeur.getByRole("button", { name: "Enregistrer le rôle" })).toBeEnabled();
    await expect(rolePlongeur.getByText("Aucun membre n'a encore ce rôle.")).toBeVisible();
    await page.reload();
    await expect(rolePlongeur.getByRole("checkbox", { checked: true })).toHaveCount(16);

    // Plusieurs permissions ajoutées et retirées à Fatou en un seul enregistrement.
    const ligneFatou = page.getByRole("row", { name: /Fatou/ });
    const permissionsFatou = page.getByRole("dialog", { name: "Permissions de Fatou" });
    await ligneFatou.getByRole("button", { name: "Permissions de Fatou" }).click();
    await expect(permissionsFatou.getByLabel("Valider la préparation")).toBeChecked();
    await permissionsFatou.getByLabel("Valider la préparation").uncheck();
    await permissionsFatou.getByLabel("Voir les statistiques").check();
    await permissionsFatou.getByLabel("Gérer les clients").check();
    await permissionsFatou.getByRole("button", { name: "Enregistrer" }).click();
    await expect(permissionsFatou).toBeHidden();
    await expect(ligneFatou.getByText("Permissions enregistrées.")).toBeVisible();
    await expect(ligneFatou.getByRole("listitem")).toHaveText([
      /Gérer les clients/,
      /Valider la préparation/,
      /Voir les statistiques/,
    ]);
    // « Comme son rôle » efface toutes les différences.
    await ligneFatou.getByRole("button", { name: "Permissions de Fatou" }).click();
    await expect(permissionsFatou.getByLabel("Voir les statistiques")).toBeChecked();
    await permissionsFatou.getByRole("button", { name: "Comme son rôle" }).click();
    await permissionsFatou.getByRole("button", { name: "Enregistrer" }).click();
    await expect(permissionsFatou).toBeHidden();
    await expect(ligneFatou.getByRole("listitem")).toHaveCount(0);

    // Attribuer le rôle personnalisé applique ses permissions, même celle retirée avant à la main.
    await ligneFatou.getByRole("button", { name: "Permissions de Fatou" }).click();
    await permissionsFatou.getByLabel("Valider la préparation").uncheck();
    await permissionsFatou.getByRole("button", { name: "Enregistrer" }).click();
    await expect(ligneFatou.getByRole("listitem")).toHaveCount(1);
    await ligneFatou.getByLabel("Rôle de Fatou").selectOption({ label: "Plongeur" });
    await ligneFatou.getByRole("button", { name: "Changer" }).last().click();
    await expect(ligneFatou.getByText("ses permissions sont appliquées")).toBeVisible();
    await expect(ligneFatou.getByLabel("Rôle de Fatou").locator("option:checked")).toHaveText(
      "Plongeur",
    );
    await expect(ligneFatou.getByRole("listitem")).toHaveCount(0);
    await ligneFatou.getByRole("button", { name: "Permissions de Fatou" }).click();
    await expect(permissionsFatou.getByRole("checkbox", { checked: true })).toHaveCount(16);
    await expect(permissionsFatou.getByLabel("Gérer l'abonnement")).not.toBeChecked();
    await permissionsFatou.getByRole("button", { name: "Annuler" }).click();
    // Modifier ensuite le rôle change tout de suite les permissions de Fatou.
    await expect(rolePlongeur.getByText(/dès l'enregistrement à : Fatou/)).toBeVisible();
    await rolePlongeur.getByLabel("Gérer l'abonnement").check();
    await rolePlongeur.getByRole("button", { name: "Enregistrer le rôle" }).click();
    await expect(rolePlongeur.getByText("Rôle enregistré avec 17 permissions.")).toBeVisible();
    await ligneFatou.getByRole("button", { name: "Permissions de Fatou" }).click();
    await expect(permissionsFatou.getByLabel("Gérer l'abonnement")).toBeChecked();
    await permissionsFatou.getByRole("button", { name: "Annuler" }).click();
    // Réseau coupé : un message, pas un bouton qui tourne sans fin.
    await page.route(`**/app/${slug}/equipe`, (route) => route.abort());
    await rolePlongeur.getByRole("button", { name: "Enregistrer le rôle" }).click();
    await expect(rolePlongeur.getByText("Enregistrement impossible.")).toBeVisible();
    await expect(rolePlongeur.getByRole("button", { name: "Enregistrer le rôle" })).toBeEnabled();
    await page.unroute(`**/app/${slug}/equipe`);

    // 5. Bruno accepte par le lien.
    const contexteBruno = await browser.newContext();
    const pageBruno = await contexteBruno.newPage();
    await seConnecter(pageBruno, bruno);
    await expect(pageBruno).toHaveURL(/\/app/);
    await pageBruno.goto(`${lienBruno.pathname}`);
    await pageBruno.getByRole("button", { name: "Rejoindre l'équipe" }).click();
    await expect(pageBruno).toHaveURL(new RegExp(`/app/${slug}`));
    await expect(pageBruno.getByRole("navigation", { name: "Menu du restaurant" })).toBeVisible();

    // 6. La nouvelle personne active son compte depuis l'e-mail puis accepte l'invitation.
    const contexteNouvelle = await browser.newContext();
    const pageNouvelle = await contexteNouvelle.newPage();
    await pageNouvelle.goto(await lienRecu(nouvelle, "Invitation"));
    await expect(pageNouvelle).toHaveURL(/\/nouveau-mot-de-passe/);
    await pageNouvelle.getByLabel("Nouveau mot de passe").fill(MOT_DE_PASSE);
    await pageNouvelle.getByLabel("Confirmer le mot de passe").fill(MOT_DE_PASSE);
    await pageNouvelle.getByRole("button", { name: "Enregistrer le mot de passe" }).click();
    await expect(pageNouvelle).toHaveURL(/\/app$/);
    await expect(pageNouvelle.getByText("Maquis Équipe")).toBeVisible();
    await pageNouvelle.getByRole("button", { name: "Rejoindre l'équipe" }).click();
    await expect(pageNouvelle).toHaveURL(new RegExp(`/app/${slug}`));
    await contexteNouvelle.close();

    // 7. Fatou se connecte avec son identifiant et choisit son code PIN.
    const contexteFatou = await browser.newContext();
    const pageFatou = await contexteFatou.newPage();
    await seConnecter(pageFatou, identifiant);
    await expect(pageFatou).toHaveURL(new RegExp(`/app/${slug}`));
    await pageFatou.goto("/compte");
    await pageFatou.getByLabel("Code PIN pour Maquis Équipe").fill("12");
    await pageFatou.getByRole("button", { name: "Enregistrer le code" }).click();
    await expect(pageFatou.getByText("Le code PIN contient 4 à 6 chiffres.")).toBeVisible();
    await pageFatou.getByLabel("Code PIN pour Maquis Équipe").fill("4821");
    await pageFatou.getByRole("button", { name: "Enregistrer le code" }).click();
    await expect(pageFatou.getByText("Code PIN enregistré.")).toBeVisible();
    await contexteFatou.close();

    // 8. L'équipe compte 4 personnes ; le retrait de Bruno coupe son accès.
    await page.reload();
    const lignes = page.getByRole("row");
    await expect(lignes).toHaveCount(5);
    await expect(page.getByRole("row", { name: /Fatou/ }).getByText("Défini")).toBeVisible();
    page.once("dialog", (dialogue) => void dialogue.accept());
    await page.getByRole("row", { name: /Bruno/ }).getByRole("button", { name: "Retirer" }).click();
    // La ligne disparaît et la personne passe dans les anciens membres.
    await expect(page.getByRole("row")).toHaveCount(4);
    await expect(page.getByText(/Anciens membres : Bruno/)).toBeVisible();

    await pageBruno.goto(`/app/${slug}`);
    await expect(pageBruno.getByRole("navigation", { name: "Menu du restaurant" })).toHaveCount(0);
    await contexteBruno.close();
  });
});
