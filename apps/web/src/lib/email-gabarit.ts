/**
 * Gabarit HTML commun à tous les e-mails Eatresto (codes, liens, commandes, rapports) :
 * bandeau blanc avec le logo centré, contenu, phrase d'accroche, puis pied de page sombre
 * avec le contact d'eatresto.com et l'adresse. Une version texte est produite en parallèle
 * pour les messageries qui n'affichent pas le HTML.
 *
 * Module pur (aucun import) : il sert aussi au script qui génère les modèles Supabase
 * (supabase/templates/*.html), lancé avec `node --experimental-strip-types`.
 */

export const MARQUE = "Eatresto";
export const SITE = "eatresto.com";
export const ADRESSE = "Dakar, Sénégal";
export const ACCROCHE =
  "Avec Eatresto, commandez et gérez vos restaurants en toute sérénité : une plateforme de confiance, à vos côtés à chaque repas.";

/** Couleurs du design system (globals.css) : rouge vif de marque, fond sombre du pied de page. */
const COULEURS = {
  marque: "#f5200a",
  texte: "#18181b",
  texteDoux: "#52525b",
  fond: "#f4f4f5",
  surface: "#ffffff",
  bordure: "#e4e4e7",
  pied: "#0a0a0b",
  piedTexte: "#a1a1aa",
};

const POLICE =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

export interface ContactEmail {
  email: string;
  telephone: string | null;
}

export interface ContenuEmail {
  /** Titre affiché en haut du contenu. */
  titre: string;
  /** Texte d'aperçu affiché par les messageries à côté du sujet. */
  apercu?: string;
  /** Paragraphes avant le code ou le bouton. */
  avant: string[];
  /** Code à usage unique, mis en valeur. */
  code?: string;
  /** Bouton d'action. */
  bouton?: { libelle: string; href: string };
  /** Texte libre conservé tel quel (rapports chiffrés), affiché en police à chasse fixe. */
  preformate?: string;
  /** Paragraphes après le code ou le bouton. */
  apres?: string[];
}

export function echapper(valeur: string): string {
  return valeur
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Mentionne eatresto.com comme lien cliquable dans un texte déjà échappé. */
function lierSite(texteEchappe: string, siteUrl: string): string {
  return texteEchappe.replace(
    /eatresto\.com/g,
    `<a href="${echapper(siteUrl)}" style="color:${COULEURS.marque};text-decoration:none;font-weight:600">eatresto.com</a>`,
  );
}

function paragraphe(texte: string, siteUrl: string): string {
  return `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:${COULEURS.texte}">${lierSite(echapper(texte), siteUrl)}</p>`;
}

function blocCode(code: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px">
<tr><td align="center" style="background:#fff5f4;border:1px solid #fdd3ce;border-radius:12px;padding:20px 12px">
<div style="font-size:13px;line-height:18px;color:${COULEURS.texteDoux};text-transform:uppercase;letter-spacing:2px;margin-bottom:8px">Votre code</div>
<div style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:36px;line-height:44px;font-weight:700;letter-spacing:10px;color:${COULEURS.marque}">${echapper(code)}</div>
</td></tr></table>`;
}

function blocBouton(bouton: { libelle: string; href: string }): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:8px auto 24px">
<tr><td align="center" bgcolor="${COULEURS.marque}" style="border-radius:999px">
<a href="${echapper(bouton.href)}" style="display:inline-block;padding:14px 32px;font-family:${POLICE};font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px">${echapper(bouton.libelle)}</a>
</td></tr></table>`;
}

function blocPreformate(texte: string): string {
  return `<pre style="margin:0 0 24px;padding:16px;background:${COULEURS.fond};border-radius:12px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:13px;line-height:20px;color:${COULEURS.texte};white-space:pre-wrap;word-break:break-word">${echapper(texte)}</pre>`;
}

/** Rend l'e-mail complet. `siteUrl` sert au logo et aux liens (ex. https://eatresto.com). */
export function rendreEmail(
  contenu: ContenuEmail,
  options: { siteUrl: string; contact: ContactEmail },
): { html: string; texte: string } {
  const siteUrl = options.siteUrl.replace(/\/$/, "");
  const { contact } = options;
  const logo = `${siteUrl}/marque/logo-eatresto-email.png`;

  const corps = [
    `<h1 style="margin:0 0 20px;font-size:24px;line-height:32px;font-weight:700;color:${COULEURS.texte}">${echapper(contenu.titre)}</h1>`,
    ...contenu.avant.map((p) => paragraphe(p, siteUrl)),
    contenu.code ? blocCode(contenu.code) : "",
    contenu.bouton ? blocBouton(contenu.bouton) : "",
    contenu.preformate ? blocPreformate(contenu.preformate) : "",
    ...(contenu.apres ?? []).map((p) => paragraphe(p, siteUrl)),
    `<p style="margin:24px 0 0;font-size:16px;line-height:24px;color:${COULEURS.texte}">L'équipe ${MARQUE}<br><a href="${echapper(siteUrl)}" style="color:${COULEURS.marque};text-decoration:none;font-weight:600">eatresto.com</a></p>`,
  ].join("\n");

  const telephone = contact.telephone
    ? `<br><a href="tel:${echapper(contact.telephone.replace(/[^\d+]/g, ""))}" style="color:#ffffff;text-decoration:none">${echapper(contact.telephone)}</a>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${echapper(contenu.titre)}</title>
</head>
<body style="margin:0;padding:0;background:${COULEURS.fond};font-family:${POLICE}">
${contenu.apercu ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${echapper(contenu.apercu)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COULEURS.fond}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:${COULEURS.surface};border-radius:16px;overflow:hidden;border:1px solid ${COULEURS.bordure}">
<tr><td style="height:6px;background:${COULEURS.marque};font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td align="center" style="padding:32px 24px 24px;border-bottom:1px solid ${COULEURS.bordure}">
<a href="${echapper(siteUrl)}" style="text-decoration:none"><img src="${echapper(logo)}" alt="${MARQUE}" width="123" height="80" style="display:block;margin:0 auto;border:0;height:80px;width:123px"></a>
</td></tr>
<tr><td style="padding:32px 32px 8px;font-family:${POLICE}">
${corps}
</td></tr>
<tr><td style="padding:24px 32px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="border-left:4px solid ${COULEURS.marque};padding:4px 0 4px 16px;font-size:15px;line-height:22px;font-style:italic;color:${COULEURS.texteDoux}">${echapper(ACCROCHE)}</td>
</tr></table>
</td></tr>
<tr><td align="center" style="background:${COULEURS.pied};padding:28px 24px;font-family:${POLICE};font-size:13px;line-height:22px;color:${COULEURS.piedTexte}">
<a href="${echapper(siteUrl)}" style="color:#ffffff;text-decoration:none;font-size:15px;font-weight:700">${SITE}</a><br>
<a href="mailto:${echapper(contact.email)}" style="color:#ffffff;text-decoration:none">${echapper(contact.email)}</a>${telephone}<br>
${echapper(ADRESSE)}<br>
<span style="color:#71717a">© ${new Date().getFullYear()} ${MARQUE}. Tous droits réservés.</span>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const lignes = [
    contenu.titre,
    "",
    ...contenu.avant.flatMap((p) => [p, ""]),
    ...(contenu.code ? [`Votre code : ${contenu.code}`, ""] : []),
    ...(contenu.bouton ? [`${contenu.bouton.libelle} : ${contenu.bouton.href}`, ""] : []),
    ...(contenu.preformate ? [contenu.preformate, ""] : []),
    ...(contenu.apres ?? []).flatMap((p) => [p, ""]),
    `L'équipe ${MARQUE}`,
    SITE,
    "",
    "—",
    ACCROCHE,
    "",
    [SITE, contact.email, contact.telephone, ADRESSE].filter(Boolean).join(" · "),
  ];
  return { html, texte: lignes.join("\n") };
}
