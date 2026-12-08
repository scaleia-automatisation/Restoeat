import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { COOKIE_THEME, lireTheme } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Restoeat", template: "%s · Restoeat" },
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
      <body className="min-h-dvh bg-fond font-sans text-texte">{children}</body>
    </html>
  );
}
