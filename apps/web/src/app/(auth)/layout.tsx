import Link from "next/link";
import { ChefHat } from "lucide-react";
import { LiensLegaux } from "@/modules/legal/composants/page-legale";

export default function MiseEnPageAuth({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="mb-8 inline-flex items-center gap-2.5 text-xl font-bold">
        <span className="inline-flex size-10 items-center justify-center rounded-xl bg-marque text-sur-marque">
          <ChefHat className="size-5" aria-hidden />
        </span>
        Restoeat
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
