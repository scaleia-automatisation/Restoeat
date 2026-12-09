import Link from "next/link";
import { Logo } from "@/components/marque/logo";
import { LiensLegaux } from "@/modules/legal/composants/page-legale";

export default function MiseEnPageAuth({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="mb-8 inline-flex" aria-label="Accueil">
        <Logo variante="empile" className="h-24 sm:h-28" prioritaire />
      </Link>
      <div className="w-full max-w-md rounded-2xl border border-bordure bg-surface p-6 shadow-sm sm:p-8">
        {children}
      </div>
      <div className="mt-8 text-xs text-texte-doux">
        <LiensLegaux />
      </div>
    </main>
  );
}
