#!/usr/bin/env node
// Génère les images des restaurants de démonstration : logo, couverture et visuel du produit
// vedette. Les sources SVG et les PNG (seul format accepté par le stockage « images » avec
// JPEG et WebP) sont écrits dans scripts/donnees-test/demo/images/ et versionnés : le seed
// n'a donc besoin de rien d'autre. À relancer seulement pour changer un visuel.
// Usage : node scripts/donnees-test/demo/generer-images.mjs
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RESTAURANTS_DEMO } from "./restaurants.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const racine = join(ici, "../../..");
const dossier = join(ici, "images");
mkdirSync(dossier, { recursive: true });

// sharp est installé avec Next.js (dépendance de l'application web), pas à la racine.
function chargerSharp() {
  const pnpm = join(racine, "node_modules/.pnpm");
  const paquet = readdirSync(pnpm).find((d) => d.startsWith("sharp@"));
  if (!paquet) throw new Error("sharp introuvable : lancez d'abord pnpm install");
  return createRequire(join(pnpm, paquet, "node_modules/sharp/package.json"))("sharp");
}
const sharp = chargerSharp();

const echapper = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const POLICE = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const POLICE_TITRE = "Georgia, 'Times New Roman', serif";

/** Tirage pseudo-aléatoire reproductible (mêmes images à chaque génération). */
function hasard(graine) {
  let s = graine;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Emblèmes des logos (dessinés dans un carré de 200 × 200 centré en 0,0)
// ---------------------------------------------------------------------------
const EMBLEMES = {
  // Marmite fumante sur trois pieds.
  fatou: (c, clair) => `
    <path d="M-70,-5 h140 a8,8 0 0 1 0,16 h-6 c-6,52 -40,72 -64,72 c-24,0 -58,-20 -64,-72 h-6 a8,8 0 0 1 0,-16z" fill="${clair}"/>
    <rect x="-82" y="-14" width="164" height="12" rx="6" fill="${clair}"/>
    <path d="M-30,-40 c-12,-14 12,-24 0,-40 M0,-40 c-12,-14 12,-24 0,-40 M30,-40 c-12,-14 12,-24 0,-40"
      stroke="${clair}" stroke-width="7" fill="none" stroke-linecap="round"/>
    <circle cx="0" cy="34" r="10" fill="${c}"/>`,
  // Baobab : tronc large et houppier.
  baobab: (c, clair) => `
    <path d="M-26,90 c6,-40 8,-70 4,-96 h44 c-4,26 -2,56 4,96z" fill="${clair}"/>
    <path d="M-22,-6 c-20,-10 -36,-26 -40,-44 M22,-6 c20,-10 36,-26 40,-44 M0,-6 v-40"
      stroke="${clair}" stroke-width="10" fill="none" stroke-linecap="round"/>
    <ellipse cx="-62" cy="-58" rx="34" ry="20" fill="${clair}"/>
    <ellipse cx="62" cy="-58" rx="34" ry="20" fill="${clair}"/>
    <ellipse cx="0" cy="-66" rx="38" ry="24" fill="${clair}"/>`,
  // Case traditionnelle (« mboa » : la maison).
  mboa: (c, clair) => `
    <path d="M-86,-4 L0,-86 L86,-4z" fill="${clair}"/>
    <rect x="-66" y="-6" width="132" height="92" rx="6" fill="${clair}"/>
    <path d="M-20,86 v-44 a20,20 0 0 1 40,0 v44z" fill="${c}"/>
    <path d="M-60,-20 L0,-74 L60,-20" stroke="${c}" stroke-width="5" fill="none"/>`,
  // Cèdre stylisé.
  cedre: (c, clair) => `
    <rect x="-9" y="40" width="18" height="50" fill="${clair}"/>
    <path d="M0,-90 L34,-52 H16 L58,-12 H26 L80,36 H-80 L-26,-12 H-58 L-16,-52 H-34z" fill="${clair}"/>`,
};

function logoSvg(r) {
  const nom = echapper(r.nom.toUpperCase());
  const taillePolice = nom.length > 14 ? 40 : 48;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="${r.couleur}"/>
  <circle cx="256" cy="200" r="132" fill="none" stroke="${r.couleurClaire}" stroke-width="6" opacity="0.45"/>
  <g transform="translate(256 200)">${EMBLEMES[r.cle](r.couleur, r.couleurClaire)}</g>
  <text x="256" y="398" text-anchor="middle" font-family="${POLICE_TITRE}" font-weight="700"
    font-size="${taillePolice}" fill="#FFFFFF" letter-spacing="1">${nom}</text>
  <text x="256" y="446" text-anchor="middle" font-family="${POLICE}" font-size="24"
    fill="${r.couleurClaire}" letter-spacing="6">${echapper(r.ville.toUpperCase())}</text>
</svg>`;
}

// Sans texte : la couverture est recadrée selon l'écran, le nom est affiché par la page.
function couvertureSvg(r, index) {
  const alea = hasard(1000 + index);
  const motifs = Array.from({ length: 26 }, () => {
    const x = Math.round(alea() * 1200);
    const y = Math.round(alea() * 400);
    const rayon = Math.round(12 + alea() * 46);
    return `<circle cx="${x}" cy="${y}" r="${rayon}" fill="none" stroke="${r.couleurClaire}" stroke-width="4" opacity="${(0.12 + alea() * 0.2).toFixed(2)}"/>`;
  }).join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400" viewBox="0 0 1200 400">
  <defs><linearGradient id="f" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${r.couleur}"/><stop offset="1" stop-color="#1C1917"/></linearGradient></defs>
  <rect width="1200" height="400" fill="url(#f)"/>
  ${motifs}
  <path d="M0,330 C200,290 400,370 600,330 C800,290 1000,370 1200,330 V400 H0z" fill="${r.couleurClaire}" opacity="0.25"/>
</svg>`;
}

// ---------------------------------------------------------------------------
// Visuels des produits vedettes (800 × 600) : assiette vue de dessus
// ---------------------------------------------------------------------------
function grains(alea, nombre, cx, cy, rx, ry, couleurs, taille = 6) {
  let sortie = "";
  for (let i = 0; i < nombre; i++) {
    const angle = alea() * Math.PI * 2;
    const distance = Math.sqrt(alea());
    const x = cx + Math.cos(angle) * rx * distance;
    const y = cy + Math.sin(angle) * ry * distance;
    const couleur = couleurs[Math.floor(alea() * couleurs.length)];
    sortie += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${taille}" ry="${(taille * 0.6).toFixed(1)}" transform="rotate(${Math.round(alea() * 180)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${couleur}"/>`;
  }
  return sortie;
}

function poisson(cx, cy, longueur, couleur, rotation, rayures = true) {
  const l = longueur / 2;
  const h = longueur * 0.22;
  const rayuresSvg = rayures
    ? Array.from({ length: 5 }, (_, i) => {
        const x = cx - l * 0.5 + i * (l * 0.25);
        return `<path d="M${x},${cy - h * 0.8} l${h * 0.5},${h * 1.6}" stroke="#3F1D0B" stroke-width="5" stroke-linecap="round" opacity="0.7"/>`;
      }).join("")
    : "";
  return `<g transform="rotate(${rotation} ${cx} ${cy})">
    <path d="M${cx + l},${cy} L${cx + l + h * 1.3},${cy - h} L${cx + l + h * 1.1},${cy} L${cx + l + h * 1.3},${cy + h}z" fill="${couleur}"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${l}" ry="${h}" fill="${couleur}"/>
    ${rayuresSvg}
    <circle cx="${cx - l * 0.72}" cy="${cy - h * 0.25}" r="${h * 0.16}" fill="#FFFFFF"/>
    <circle cx="${cx - l * 0.72}" cy="${cy - h * 0.25}" r="${h * 0.08}" fill="#111827"/>
  </g>`;
}

function rondelle(cx, cy, r, couleur, coeur) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${couleur}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.45}" fill="${coeur}"/>`;
}

const PLATS = {
  fatou: (alea) => `
    ${grains(alea, 900, 400, 300, 190, 150, ["#C2410C", "#EA580C", "#B45309", "#DC2626"], 7)}
    ${poisson(420, 280, 190, "#92400E", -18)}
    <path d="M300,215 q30,-40 70,-10 q-20,40 -70,10z" fill="#4D7C0F"/>
    <path d="M285,235 q25,-30 55,-5" stroke="#365314" stroke-width="4" fill="none"/>
    ${rondelle(520, 360, 26, "#F97316", "#FDBA74")}
    ${rondelle(470, 395, 22, "#F97316", "#FDBA74")}
    <rect x="300" y="340" width="70" height="34" rx="14" transform="rotate(-20 335 357)" fill="#FEF3C7" stroke="#D6D3D1" stroke-width="3"/>
    <path d="M520,220 q40,-25 60,15 q-35,25 -60,-15z" fill="#65A30D"/>
    <circle cx="560" cy="300" r="14" fill="#7C2D12"/>`,
  baobab: (alea) => `
    ${grains(alea, 700, 300, 320, 120, 110, ["#FEF9C3", "#FEF08A", "#FDE68A", "#FFFBEB"], 6)}
    ${poisson(470, 270, 240, "#78350F", 12)}
    ${rondelle(520, 420, 30, "#DC2626", "#FCA5A5")}
    ${rondelle(580, 395, 26, "#DC2626", "#FCA5A5")}
    <ellipse cx="455" cy="430" rx="34" ry="18" fill="none" stroke="#E9D5FF" stroke-width="8"/>
    <ellipse cx="400" cy="448" rx="26" ry="14" fill="none" stroke="#E9D5FF" stroke-width="7"/>
    <path d="M250,200 q10,-30 40,-36" stroke="#15803D" stroke-width="8" fill="none" stroke-linecap="round"/>
    <path d="M245,205 q-4,30 14,46 q20,-6 18,-44z" fill="#DC2626"/>`,
  mboa: (alea) => {
    const morceaux = [
      [330, 260],
      [420, 230],
      [500, 280],
      [380, 340],
      [460, 350],
    ].map(
      ([x, y], i) =>
        `<path d="M${x - 40},${y} q10,-40 45,-34 q40,6 36,40 q-6,34 -44,32 q-34,-2 -37,-38z" fill="${i % 2 ? "#9A3412" : "#B45309"}"/><path d="M${x - 20},${y - 12} q20,-10 36,4" stroke="#FCD34D" stroke-width="4" fill="none" opacity="0.7"/>`,
    );
    const plantains = Array.from({ length: 7 }, (_, i) => {
      const angle = (i / 7) * Math.PI * 2;
      const x = 400 + Math.cos(angle) * 170;
      const y = 300 + Math.sin(angle) * 130;
      return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="30" ry="18" transform="rotate(${Math.round((angle * 180) / Math.PI + 90)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="#F59E0B" stroke="#B45309" stroke-width="4"/>`;
    }).join("");
    return `${plantains}${morceaux.join("")}
    ${grains(alea, 40, 410, 300, 150, 110, ["#16A34A", "#F97316", "#FACC15"], 9)}`;
  },
  cedre: () => `
    <g transform="rotate(-24 400 300)">
      <rect x="230" y="245" width="300" height="110" rx="55" fill="#FDE7C3" stroke="#D6A85C" stroke-width="5"/>
      <path d="M260,262 l230,0 M255,300 l250,0 M262,338 l230,0" stroke="#E8C48A" stroke-width="5" stroke-dasharray="18 14"/>
      <ellipse cx="530" cy="300" rx="34" ry="55" fill="#FEF3C7" stroke="#D6A85C" stroke-width="5"/>
      <ellipse cx="530" cy="300" rx="24" ry="44" fill="#B45309"/>
      <circle cx="522" cy="285" r="7" fill="#F1F5F9"/><circle cx="537" cy="312" r="6" fill="#65A30D"/>
      <circle cx="524" cy="320" r="5" fill="#DC2626"/>
    </g>
    ${Array.from({ length: 9 }, (_, i) => `<rect x="${250 + (i % 3) * 22}" y="${160 + Math.floor(i / 3) * 16}" width="14" height="80" rx="4" transform="rotate(${-20 + i * 6} ${257 + (i % 3) * 22} ${200 + Math.floor(i / 3) * 16})" fill="#FBBF24" stroke="#D97706" stroke-width="2"/>`).join("")}
    <ellipse cx="290" cy="420" rx="36" ry="22" fill="#F5F5F4" stroke="#D6D3D1" stroke-width="3"/>
    <ellipse cx="290" cy="416" rx="24" ry="13" fill="#FAFAF9"/>`,
};

function produitSvg(r, index) {
  const alea = hasard(42 + index);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <defs>
    <radialGradient id="fond" cx="0.5" cy="0.45" r="0.75">
      <stop offset="0" stop-color="${r.couleurClaire}"/><stop offset="1" stop-color="${r.couleur}"/>
    </radialGradient>
    <radialGradient id="assiette" cx="0.45" cy="0.4" r="0.6">
      <stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E7E5E4"/>
    </radialGradient>
  </defs>
  <rect width="800" height="600" fill="url(#fond)"/>
  <ellipse cx="410" cy="320" rx="285" ry="245" fill="#000000" opacity="0.18"/>
  <ellipse cx="400" cy="300" rx="285" ry="245" fill="url(#assiette)"/>
  <ellipse cx="400" cy="300" rx="230" ry="195" fill="none" stroke="#D6D3D1" stroke-width="3"/>
  ${PLATS[r.cle](alea)}
</svg>`;
}

let index = 0;
for (const r of RESTAURANTS_DEMO) {
  const images = {
    [`${r.cle}-logo`]: [logoSvg(r), 512],
    [`${r.cle}-couverture`]: [couvertureSvg(r, index), 1200],
    [`${r.cle}-vedette`]: [produitSvg(r, index), 800],
  };
  for (const [nom, [svg, largeur]] of Object.entries(images)) {
    writeFileSync(join(dossier, `${nom}.svg`), svg);
    await sharp(Buffer.from(svg))
      .resize({ width: largeur })
      .png({ compressionLevel: 9 })
      .toFile(join(dossier, `${nom}.png`));
  }
  index++;
}
console.log(`Images générées dans ${dossier}`);
