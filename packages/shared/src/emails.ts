import { z } from "zod";

/**
 * Domaine des adresses e-mail de Restoeat. C'est le seul endroit à changer si le domaine
 * change ; côté serveur, la variable d'environnement EMAIL_DOMAINE le remplace.
 */
export const DOMAINE_EMAIL_PAR_DEFAUT = "eatresto.com";

/** Boîtes de réception de la plateforme (partie avant le @). */
export const BOITES_EMAIL = {
  /** Adresse générale : expéditeur par défaut et contact des clients. */
  bonjour: "bonjour",
  /** Restaurants partenaires ou candidats. */
  restaurants: "restaurants",
  /** Candidatures spontanées et recrutement. */
  recrutement: "recrutement",
  /** Questions sur une commande passée. */
  commande: "commande",
} as const;
export type BoiteEmail = keyof typeof BOITES_EMAIL;

/** Nettoie un domaine saisi (« @Eatresto.com » → « eatresto.com ») ; refuse une valeur invalide. */
export function normaliserDomaineEmail(domaine: string | null | undefined): string {
  const propre = (domaine ?? "").trim().toLowerCase().replace(/^@/, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(propre) ? propre : DOMAINE_EMAIL_PAR_DEFAUT;
}

export function adresseEmail(boite: BoiteEmail, domaine?: string | null): string {
  return `${BOITES_EMAIL[boite]}@${normaliserDomaineEmail(domaine)}`;
}

/** Objet d'un message envoyé depuis le formulaire de contact. */
export const SUJETS_CONTACT = ["client", "restaurant", "candidature", "commande"] as const;
export type SujetContact = (typeof SUJETS_CONTACT)[number];

export const LIBELLES_SUJET_CONTACT: Record<SujetContact, string> = {
  client: "Je suis client",
  restaurant: "Je suis un restaurant",
  candidature: "Candidature / recrutement",
  commande: "Question sur une commande",
};

/** Boîte qui reçoit chaque type de message. */
export const BOITE_PAR_SUJET: Record<SujetContact, BoiteEmail> = {
  client: "bonjour",
  restaurant: "restaurants",
  candidature: "recrutement",
  commande: "commande",
};

export function adresseContact(sujet: SujetContact, domaine?: string | null): string {
  return adresseEmail(BOITE_PAR_SUJET[sujet], domaine);
}

const texteFacultatif = (max: number, message: string) =>
  z.string().trim().max(max, message).optional().default("");

/** Formulaire de contact public. `site` est un champ piège invisible : rempli, c'est un robot. */
export const schemaMessageContact = z.object({
  sujet: z.enum(SUJETS_CONTACT, { message: "Choisissez l'objet de votre message." }),
  nom: z.string().trim().min(1, "Indiquez votre nom.").max(100, "100 caractères au plus."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Adresse e-mail trop longue.")
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "Adresse e-mail invalide."),
  telephone: texteFacultatif(30, "30 caractères au plus.").refine(
    (v) => v === "" || /^[+0-9 ().-]{6,30}$/.test(v),
    "Numéro de téléphone invalide.",
  ),
  commande: texteFacultatif(40, "40 caractères au plus."),
  message: z
    .string()
    .trim()
    .min(10, "Votre message est trop court.")
    .max(4000, "4 000 caractères au plus."),
  site: z.string().optional().default(""),
});
export type MessageContact = z.infer<typeof schemaMessageContact>;
