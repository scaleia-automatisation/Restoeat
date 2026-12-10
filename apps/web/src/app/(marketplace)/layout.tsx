import { EnTetePublic } from "@/modules/marketplace/composants/en-tete-public";
import { PiedDePage } from "@/modules/marketplace/composants/pied-de-page";

export default function LayoutMarketplace({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <EnTetePublic />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        {children}
      </main>
      <PiedDePage />
    </div>
  );
}
