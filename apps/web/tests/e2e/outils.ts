import { createHmac, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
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

/** Code TOTP (RFC 6238) à partir d'une clé en base32, comme le ferait une application d'authentification. */
export function codeTotp(secretBase32: string, instant = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const caractere of secretBase32.replace(/=+$/, "").toUpperCase()) {
    bits += alphabet.indexOf(caractere).toString(2).padStart(5, "0");
  }
  const octets = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(Math.floor(instant / 1000 / 30)));
  const hmac = createHmac("sha1", octets).update(compteur).digest();
  const decalage = hmac[hmac.length - 1]! & 0xf;
  const valeur = (hmac.readUInt32BE(decalage) & 0x7fffffff) % 1_000_000;
  return valeur.toString().padStart(6, "0");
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
 * Crée un Super Admin, le connecte et active sa double authentification par l'interface.
 * La page se retrouve dans l'administration avec une session vérifiée (aal2).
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
  await expect(page).toHaveURL(/\/compte\/securite\?obligatoire=1/);
  await page.getByRole("button", { name: "Activer la double authentification" }).click();
  const secret = (await page.getByTestId("cle-totp").textContent())!.trim();
  await page.getByLabel("Code à 6 chiffres").fill(codeTotp(secret));
  await page.getByRole("button", { name: "Confirmer l'activation" }).click();
  // Le chemin seul : l'adresse de la page d'activation se termine aussi par « suivant=/admin ».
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
