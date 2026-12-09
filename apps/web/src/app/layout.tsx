import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { COOKIE_THEME, lireTheme } from "@/lib/theme";
import { BandeauConsentement } from "@/modules/legal/composants/choix-cookies";
import "./globals.css";

export const metadata: Metadata = {
  // Adresse absolue des images de partage (og:image) : le site public est eatresto.com.
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://eatresto.com"),
  title: { default: "Eatresto", template: "%s · Eatresto" },
  description: "Gestion des commandes et des opérations des restaurants.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf8" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1917" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = lireTheme((await cookies()).get(COOKIE_THEME)?.value);
  return (
    <html lang="fr" data-theme={theme}>
      <body className="min-h-dvh bg-fond font-sans text-texte">
        {children}
        {/* Rien de facultatif sans rapports d'erreurs du navigateur : pas de bandeau. */}
        {process.env.NEXT_PUBLIC_SENTRY_DSN ? <BandeauConsentement /> : null}
      </body>
    </html>
  );
}
