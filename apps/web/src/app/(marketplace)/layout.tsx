import Link from "next/link";
import { Logo } from "@/components/marque/logo";
import { LiensLegaux } from "@/modules/legal/composants/page-legale";
import { EnTetePublic } from "@/modules/marketplace/composants/en-tete-public";

export default function LayoutMarketplace({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <EnTetePublic />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        {children}
      </main>
      <footer className="flex flex-col items-center gap-3 border-t border-bordure px-4 py-6 text-center text-sm text-texte-doux">
        <Logo variante="empile" className="h-12" />
        <p>
          Paiement au restaurant ou à la livraison, aucun paiement en ligne.{" "}
          <Link href="/inscription" className="text-marque hover:underline">
            Inscrire mon restaurant
          </Link>
        </p>
        <LiensLegaux />
      </footer>
    </div>
  );
}
