import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** Les tests d'authentification ont besoin de la base Supabase locale (pnpm db:start). */
export const supabaseDisponible = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.SUPABASE_SECRET_KEY &&
  process.env.MAILPIT_URL,
);

export const MOT_DE_PASSE = "Restoeat2026!";

export function emailUnique(prefixe: string): string {
  return `${prefixe}-${randomUUID().slice(0, 8)}@test.restoeat.local`;
}

export function clientAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Attend l'e-mail reçu par une adresse (Mailpit, base locale) et renvoie le chemin du lien Restoeat. */
export async function lienRecu(email: string, sujetContient: string): Promise<string> {
  const base = process.env.MAILPIT_URL!;
  let lien: string | null = null;
  await expect
    .poll(
      async () => {
        const recherche = await fetch(
          `${base}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
        );
        const { messages } = (await recherche.json()) as {
          messages: { ID: string; Subject: string }[];
        };
        const message = messages.find((m) => m.Subject.includes(sujetContient));
        if (!message) return null;
        const detail = await fetch(`${base}/api/v1/message/${message.ID}`);
        const { HTML } = (await detail.json()) as { HTML: string };
        const correspondance = HTML.match(/href="([^"]*\/auth\/confirmation\?[^"]+)"/);
        lien = correspondance?.[1]?.replaceAll("&amp;", "&") ?? null;
        return lien;
      },
      { timeout: 15_000, message: `E-mail « ${sujetContient} » pour ${email}` },
    )
    .not.toBeNull();
  const url = new URL(lien!);
  return `${url.pathname}${url.search}`;
}

const messagesDejaLus = new Set<string>();

/**
 * Attend l'e-mail « Votre connexion à eatresto.com » le plus récent reçu par une adresse (Mailpit) et renvoie
 * le code à 6 chiffres. Chaque e-mail n'est lu qu'une fois : un renvoi donne bien le nouveau code.
 */
export async function codeRecu(email: string, sujet = "connexion à eatresto.com"): Promise<string> {
  const base = process.env.MAILPIT_URL!;
  let code: string | null = null;
  await expect
    .poll(
      async () => {
        const recherche = await fetch(
          `${base}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
        );
        const { messages } = (await recherche.json()) as {
          messages: { ID: string; Subject: string }[];
        };
        const message = messages.find(
          (m) => m.Subject.includes(sujet) && !messagesDejaLus.has(m.ID),
        );
        if (!message) return null;
        const detail = await fetch(`${base}/api/v1/message/${message.ID}`);
        const { Text } = (await detail.json()) as { Text: string };
        code = Text.match(/\b(\d{6})\b/)?.[1] ?? null;
        if (code) messagesDejaLus.add(message.ID);
        return code;
      },
      { timeout: 15_000, message: `E-mail « ${sujet} » pour ${email}` },
    )
    .not.toBeNull();
  return code!;
}

export async function seConnecter(page: Page, identifiant: string, motDePasse = MOT_DE_PASSE) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail ou identifiant").fill(identifiant);
  await page.getByLabel("Mot de passe", { exact: true }).fill(motDePasse);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

/** Crée un compte déjà confirmé (sans passer par l'e-mail) et renvoie son adresse. */
export async function creerCompteConfirme(prefixe: string, prenom = "Awa"): Promise<string> {
  const email = emailUnique(prefixe);
  const { error } = await clientAdmin().auth.admin.createUser({
    email,
    password: MOT_DE_PASSE,
    email_confirm: true,
    user_metadata: { prenom, nom: "Test" },
  });
  expect(error).toBeNull();
  return email;
}

/** Crée un restaurant pour un compte existant, comme le ferait le formulaire de création. */
export async function creerRestaurantPour(
  email: string,
  nom: string,
): Promise<{ id: string; slug: string }> {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error: erreurConnexion } = await client.auth.signInWithPassword({
    email,
    password: MOT_DE_PASSE,
  });
  expect(erreurConnexion).toBeNull();
  const { data, error } = await client.rpc("creer_restaurant", {
    nom_restaurant: nom,
    ville_restaurant: "Abidjan",
    pays_restaurant: "CI",
    devise_restaurant: "XOF",
    fuseau_restaurant: "Africa/Abidjan",
  });
  expect(error).toBeNull();
  const ligne = (data as { id_restaurant: string; slug_restaurant: string }[])[0]!;
  return { id: ligne.id_restaurant, slug: ligne.slug_restaurant };
}

/**
 * Crée un Super Admin, le connecte et saisit le code reçu par e-mail.
 * La page se retrouve dans l'administration avec une session vérifiée.
 */
export async function connecterSuperAdmin(page: Page): Promise<{ id: string; email: string }> {
  const email = emailUnique("superadmin");
  const admin = clientAdmin();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: MOT_DE_PASSE,
    email_confirm: true,
    user_metadata: { prenom: "Super", nom: "Admin" },
  });
  expect(error).toBeNull();
  const { error: erreurRole } = await admin
    .from("utilisateurs_roles")
    .insert({ utilisateur_id: data.user!.id, role: "super_admin" });
  expect(erreurRole).toBeNull();

  await seConnecter(page, email);
  await expect(page).toHaveURL(/\/connexion\/double-authentification/);
  await page.getByLabel("Code à 6 chiffres").fill(await codeRecu(email));
  await page.getByRole("button", { name: "Valider" }).click();
  // Le chemin seul : l'adresse de la page du code se termine aussi par « suivant=/admin ».
  await expect(page).toHaveURL((adresse) => adresse.pathname === "/admin");
  return { id: data.user!.id, email };
}

/** Client Supabase connecté avec un compte existant (appels comme depuis l'application). */
export async function clientConnecte(email: string) {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error } = await client.auth.signInWithPassword({ email, password: MOT_DE_PASSE });
  expect(error).toBeNull();
  return client;
}

/** Déconnexion depuis la barre du compte : sur téléphone, le bouton est dans le menu repliable. */
export async function seDeconnecterDeLaBarre(page: Page) {
  const menu = page.getByRole("button", { name: "Ouvrir le menu" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "Se déconnecter" }).click();
}

/** Ouvre un lien du menu d'un espace connecté : sur téléphone, le menu est d'abord déplié. */
export async function cliquerDansLeMenu(menu: Locator, lien: { name: string | RegExp }) {
  const bouton = menu.getByRole("button", { name: /^Menu/ });
  if ((await bouton.isVisible()) && (await bouton.getAttribute("aria-expanded")) !== "true") {
    await bouton.click();
  }
  await menu.getByRole("link", lien).click();
}
