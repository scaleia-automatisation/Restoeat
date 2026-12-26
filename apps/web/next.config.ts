import type { NextConfig } from "next";

/** En-têtes de sécurité appliqués à toutes les pages (voir docs/SECURITY.md §9). */
const entetesSecurite = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

/** Pages montrées dans la fenêtre « Aperçu » ou l'onglet « Borne » : affichables dans un cadre, par Restoeat seulement. */
const PAGES_EN_APERCU = ["/ecran/:ecran/apercu", "/restaurants/:slug/commander"];

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@restoeat/shared"],
  // Lecture des photos HEIC (iPhone) : module WebAssembly chargé tel quel par Node.
  serverExternalPackages: ["heic-decode"],
  // Les images de la carte (3 Mo au plus) passent par des actions serveur.
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
    // Le cache disque de Turbopack en dev a provoqué un plantage interne (« task is missing in
    // memory or persistent storage ») qui coupait le serveur local : désactivé, le cache reste en mémoire.
    turbopackFileSystemCacheForDev: false,
  },
  async headers() {
    return [
      { source: "/:path*", headers: entetesSecurite },
      ...PAGES_EN_APERCU.map((source) => ({
        source,
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      })),
    ];
  },
};

export default config;
