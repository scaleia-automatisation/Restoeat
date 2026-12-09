import type { MetadataRoute } from "next";

/** Manifeste d'application (ajout à l'écran d'accueil) avec les icônes Eatresto. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Eatresto",
    short_name: "Eatresto",
    description: "Gestion des commandes et des opérations des restaurants.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icones/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icones/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icones/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
